import useFyllStore, {
  generateOrderNumber,
  generateProductId,
  generateVariantBarcode,
  type Customer,
  type Order,
  type OrderItem,
  type Product,
  type SocialCheckoutDraft,
} from '@/lib/state/fyll-store';
import { statusNameForStep } from '@/lib/lite-orders';
import { planBillOrder } from '@/lib/bill-order-plan';
import { addBusinessDays, getCustomerTrackingCode, resolveOrderTimeline } from '@/lib/fulfillment';
import { getFyllPublicAppOrigin } from '@/lib/fyll-app-url';
import { normalizeProductType } from '@/lib/product-utils';
import { supabaseData } from '@/lib/supabase/data';
import { queueSocialCheckoutEmail } from '@/lib/supabase/social-checkout-emails';
import { buildCustomerTrackingUrl } from '@/lib/tracking-url';

// "Money received": confirms a payment link and makes its order straight from the bill. Products and the customer are
// saved quietly on the way, so a seller never has to set up inventory first.

const randomId = () => Math.random().toString(36).substring(2, 15);
const sameText = (left?: string, right?: string) => (left ?? '').trim().toLowerCase() === (right ?? '').trim().toLowerCase();
const digitsOnly = (value?: string) => (value ?? '').replace(/\D/g, '').replace(/^234/, '0');
const isCancelled = (order: Order) => /cancel|refund/i.test(order.status ?? '');

const findReusableProduct = (products: Product[], name: string) => products.find((product) => (
  normalizeProductType(product.productType) === 'product'
  && !product.isArchived
  && !product.isDiscontinued
  && product.variants.length === 1
  && sameText(product.name, name)
));

const findCustomer = (customers: Customer[], draft: SocialCheckoutDraft) => {
  const email = draft.customerEmail?.trim() ?? '';
  const phone = digitsOnly(draft.customerPhone);
  const byContact = customers.find((customer) => (
    (email && sameText(customer.email, email)) || (phone && digitsOnly(customer.phone) === phone)
  ));
  if (byContact) return byContact;
  // Two different people can share a name, so the name alone only counts when there is no contact detail to go by.
  if (email || phone) return undefined;
  return customers.find((customer) => sameText(customer.fullName, draft.customerName));
};

export type BillOrderResult = { order: Order; draft: SocialCheckoutDraft };

export async function confirmPaymentAndCreateOrder({
  draft,
  readyDays,
  businessId,
  staffName,
  currencySymbol,
}: {
  draft: SocialCheckoutDraft;
  readyDays: number;
  businessId: string;
  staffName?: string;
  currencySymbol: string;
}): Promise<BillOrderResult> {
  // A teammate may have dealt with this payment already, so work from the saved copy, not the one on screen.
  const rows = await supabaseData.fetchCollection<SocialCheckoutDraft>('social_checkouts', businessId);
  const latest = rows.find((row) => row.data.id === draft.id)?.data;
  if (!latest) throw new Error('This bill no longer exists.');
  if (latest.status === 'rejected' || latest.status === 'cancelled') throw new Error('This bill was closed by your team.');

  const reference = `SC-${latest.id}`;
  const orders = () => useFyllStore.getState().orders;
  const existing = orders().find((order) => latest.convertedOrderId && order.id === latest.convertedOrderId)
    ?? orders().find((order) => sameText(order.socialCheckoutReference, reference) && !isCancelled(order));
  if (latest.convertedOrderId && !existing) throw new Error('An order was already made for this bill. Refresh to see it.');

  let order = existing;
  if (!order) {
    const plan = planBillOrder(latest.billNote, latest.amount, currencySymbol);
    const now = new Date();
    const nowIso = now.toISOString();

    const customerName = latest.customerName?.trim() ?? '';
    let customerId: string | undefined;
    if (customerName) {
      const known = findCustomer(useFyllStore.getState().customers, latest);
      customerId = known?.id ?? randomId();
      if (!known) {
        await useFyllStore.getState().addCustomer({
          id: customerId,
          fullName: customerName,
          email: latest.customerEmail?.trim() ?? '',
          phone: latest.customerPhone?.trim() ?? '',
          defaultState: latest.deliveryState ?? '',
          defaultAddress: latest.deliveryAddress?.trim() ?? '',
          defaultPostcode: latest.deliveryPostcode?.trim() ?? '',
          createdAt: nowIso,
        }, businessId);
      }
    }

    const items: OrderItem[] = [];
    for (const line of plan.items) {
      let product = findReusableProduct(useFyllStore.getState().products, line.name);
      if (!product) {
        const productId = generateProductId();
        product = {
          id: productId,
          name: line.name,
          description: 'Saved from a bill.',
          categories: ['Custom'],
          variants: [{
            id: `${productId}-1`,
            sku: `CUSTOM-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
            barcode: generateVariantBarcode(),
            variableValues: {},
            stock: 0,
            sellingPrice: line.unitPrice,
          }],
          lowStockThreshold: 0,
          createdAt: nowIso,
          productType: 'product',
          createdBy: staffName,
          useGlobalStock: false,
        };
        await useFyllStore.getState().addProduct(product, businessId);
      }
      items.push({
        id: `item-${randomId()}`,
        productId: product.id,
        variantId: product.variants[0].id,
        productName: line.name,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
      });
    }

    const timeline = resolveOrderTimeline(
      { deliveryState: latest.deliveryState, fulfillmentMethod: 'delivery' },
      useFyllStore.getState().orderTimelineSettings,
    );
    const eta = addBusinessDays(now, readyDays).toISOString();
    const orderNumber = generateOrderNumber();
    // Tied to the bill, so trying again after a dropped connection saves over the same order instead of adding a second.
    const steadyId = `sc-${latest.id.toLowerCase()}`;
    const newOrder: Order = {
      id: orders().some((entry) => entry.id === steadyId) ? randomId() : steadyId,
      orderNumber,
      customerTrackingCode: getCustomerTrackingCode({ id: '', orderNumber, customerTrackingCode: undefined }),
      socialCheckoutReference: reference,
      customerId,
      customerName: customerName || 'Customer',
      customerEmail: latest.customerEmail?.trim() ?? '',
      customerPhone: latest.customerPhone?.trim() ?? '',
      deliveryState: latest.deliveryState ?? '',
      deliveryAddress: latest.deliveryAddress?.trim() ?? '',
      deliveryPostcode: latest.deliveryPostcode?.trim() ?? '',
      fulfillmentMethod: 'delivery',
      orderTypeId: timeline.orderType.id,
      orderTypeName: timeline.orderType.name,
      items,
      services: [],
      additionalCharges: plan.additionalCharges,
      additionalChargesNote: plan.additionalCharges > 0 ? 'Not itemised on the bill' : '',
      deliveryFee: plan.deliveryFee,
      discountAmount: plan.discountAmount || undefined,
      paymentMethod: 'Bank Transfer',
      status: statusNameForStep('processing', useFyllStore.getState().orderStatuses),
      source: 'Social Checkout',
      subtotal: plan.subtotal,
      totalAmount: plan.totalAmount,
      fulfillmentStartedAt: nowIso,
      fulfillmentTimelineDays: readyDays,
      customReadyDays: readyDays,
      fulfillmentOriginalEta: eta,
      fulfillmentEffectiveEta: eta,
      orderDate: nowIso,
      createdAt: nowIso,
      updatedAt: nowIso,
      createdBy: staffName,
    };
    await useFyllStore.getState().addOrder(newOrder, businessId);
    order = orders().find((entry) => entry.id === newOrder.id) ?? newOrder;

    // The order is safe by now. A failed stock count must not stop the payment from being confirmed.
    for (const item of items) {
      try {
        await useFyllStore.getState().updateVariantStock(item.productId, item.variantId, -item.quantity, businessId);
      } catch (error) {
        console.warn('Stock update after bill order failed:', error);
      }
    }
  }

  const confirmedAt = new Date().toISOString();
  const wasVerified = latest.status === 'verified';
  const noReceipt = !latest.submittedAt && !latest.proofImageUrl;
  const actor = staffName ?? 'Staff';
  const updatedDraft: SocialCheckoutDraft = {
    ...latest,
    status: 'verified',
    ...(noReceipt && !wasVerified ? { manuallyConfirmed: true } : {}),
    convertedOrderId: order.id,
    reviewedBy: latest.reviewedBy && wasVerified ? latest.reviewedBy : staffName,
    reviewedAt: latest.reviewedAt && wasVerified ? latest.reviewedAt : confirmedAt,
    activityLog: [
      ...(latest.activityLog ?? []),
      { id: `social-order-${confirmedAt}`, action: `Order ${order.orderNumber} created from the bill`, actor, createdAt: confirmedAt },
    ],
    updatedAt: confirmedAt,
  };
  await supabaseData.upsertCollection('social_checkouts', businessId, [updatedDraft]);

  if (updatedDraft.customerEmail?.trim()) {
    queueSocialCheckoutEmail({ type: 'order_created', businessId, checkoutCode: latest.id, orderId: order.id });
  }
  return { order, draft: updatedDraft };
}

export const formatReadyDate = (value: Date | string) => new Date(value).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

type MessageBusiness = { businessName?: string; businessSlug?: string };

export const buildOrderTrackingLink = (order: Order, business: MessageBusiness) => buildCustomerTrackingUrl({
  origin: getFyllPublicAppOrigin(),
  businessName: business.businessName,
  businessSlug: business.businessSlug,
  trackingCode: getCustomerTrackingCode(order),
  email: order.customerEmail,
});

export const buildOnTheWayMessage = (order: Order, business: MessageBusiness) => (
  `Your order is on the way.\nFollow it here: ${buildOrderTrackingLink(order, business)}`
);

export const buildThankYouMessage = (business: MessageBusiness) => (
  `Your order has been delivered. Thank you for buying from ${business.businessName?.trim() || 'us'}!`
);

export const buildOrderTrackingMessage = (order: Order, business: MessageBusiness) => {
  const eta = order.fulfillmentEffectiveEta ?? order.fulfillmentOriginalEta;
  const url = buildOrderTrackingLink(order, business);
  return [
    'Payment received, thank you!',
    eta ? `Your order should be ready by ${formatReadyDate(eta)}.` : '',
    `Follow it here: ${url}`,
  ].filter(Boolean).join('\n');
};
