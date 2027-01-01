import { supabase } from './supabase';

// "Send to Fyll Shopper": an order the seller logs by hand (WhatsApp, Instagram, walk-in) is sent to the shopper on
// WhatsApp from Fyll, and shows up in their Fyll Shopper account (account.fyll.store). Fyll Store owns the message:
// Ops asks its send-order-email function to send one stage of the order, and keeps the result on the order.

// Off until Fyll Store sends shopper_order_whatsapp and Meta has approved the templates: while it's off the switch is
// hidden on the order form and nothing is sent. Orders still save customerPhoneE164. Set to true to launch.
export const SHOPPER_SHARE_LIVE = false;

export type ShopperShareStage = 'confirmed' | 'out_for_delivery' | 'delivered';
export type ShopperShareStatus = 'pending' | 'sent' | 'failed' | 'off';

export interface ShopperShare {
  enabled: boolean;
  status: ShopperShareStatus;
  sentAt?: string | null;
  reason?: string | null;
  // The last stage sent, so each stage is only ever sent once.
  lastStageSent?: ShopperShareStage | null;
}

type ShareableOrder = {
  id: string;
  source?: string;
  customerPhone?: string;
  customerPhoneE164?: string;
  fyllCheckout?: unknown;
  shopperShare?: ShopperShare;
};

/**
 * A phone number as +234…, or null when it isn't a Nigerian mobile number. Nigeria only for now.
 * 0803…, 803…, 234803…, +234 803… and +234 0803… all become +234803…. The same rules as the
 * list_public_orders_by_phone lookup, so a number saved here is found there.
 */
export const normalizeShopperPhone = (input?: string | null): string | null => {
  let digits = (input ?? '').replace(/\D/g, '');
  if (digits.startsWith('2340') && digits.length === 14) digits = `234${digits.slice(4)}`;
  else if (digits.startsWith('0') && digits.length === 11) digits = `234${digits.slice(1)}`;
  else if (digits.length === 10 && /^[789]/.test(digits)) digits = `234${digits}`;
  return /^234[789][01]\d{8}$/.test(digits) ? `+${digits}` : null;
};

/** Storefront checkout orders already email the shopper, so they never get the switch. */
export const isStorefrontCheckoutOrder = (order: Pick<ShareableOrder, 'source' | 'fyllCheckout'>) => {
  const source = (order.source ?? '').trim().toLowerCase().replace(/[_-]+/g, ' ');
  return Boolean(order.fyllCheckout) || source === 'storefront' || source === 'fyll checkout';
};

const REASON_TEXT: Record<string, string> = {
  invalid_phone: "the phone number doesn't look right",
  no_phone: 'there is no phone number',
  whatsapp_not_configured: "WhatsApp sending isn't set up yet",
  not_available: "WhatsApp sending isn't switched on yet",
  template_not_approved: "the WhatsApp message is still waiting for Meta's approval",
  order_not_found: "the order couldn't be found",
  unauthorized: 'you need to sign in again',
  network: 'no connection',
};

/** The reason a send failed, in words for the seller. Meta's own error text is shown as it is. */
export const describeShopperShareReason = (reason?: string | null) => {
  const key = (reason ?? '').trim();
  if (!key) return 'something went wrong';
  return REASON_TEXT[key] ?? key;
};

const readReason = async (value: unknown): Promise<string | null> => {
  if (!value || typeof value !== 'object') return null;
  const record = value as { reason?: unknown; error?: unknown; context?: unknown };
  if (typeof record.reason === 'string' && record.reason) return record.reason;
  if (typeof record.error === 'string' && record.error) return record.error;
  // A FunctionsHttpError keeps the Response in context: its JSON body may carry the reason.
  const response = record.context as { json?: () => Promise<unknown> } | undefined;
  if (response && typeof response.json === 'function') {
    try {
      return readReason(await response.json());
    } catch {
      return null;
    }
  }
  return null;
};

/** Ask Fyll Store to send one stage of the order to the shopper on WhatsApp. Never throws. */
export const requestShopperWhatsApp = async (
  orderId: string,
  stage: ShopperShareStage,
): Promise<{ ok: boolean; reason?: string }> => {
  try {
    const { data, error } = await supabase.functions.invoke('send-order-email', {
      body: { type: 'shopper_order_whatsapp', orderId, stage },
    });
    if (error) {
      const reason = await readReason(error);
      const status = (error as { context?: { status?: number } }).context?.status;
      if (status === 401 || status === 403) return { ok: false, reason: reason ?? 'unauthorized' };
      return { ok: false, reason: reason ?? (status ? `error_${status}` : 'network') };
    }
    // Until Fyll Store knows this type the function just answers "ok" as text: that is not a send.
    if (!data || typeof data !== 'object' || typeof (data as { ok?: unknown }).ok !== 'boolean') {
      return { ok: false, reason: 'not_available' };
    }
    const result = data as { ok: boolean; reason?: unknown };
    if (result.ok) return { ok: true };
    return { ok: false, reason: typeof result.reason === 'string' && result.reason ? result.reason : 'unknown' };
  } catch (error) {
    console.warn('Send to Fyll Shopper failed:', error);
    return { ok: false, reason: 'network' };
  }
};

/** Whether this stage still needs sending: the switch is on and the stage hasn't gone out already. */
// A send is "pending" while it runs. Try again may restart one that never finished (the app closed mid-send).
export const shouldSendShopperStage = (order: ShareableOrder, stage: ShopperShareStage, retry = false) => {
  const share = order.shopperShare;
  if (!share?.enabled) return false;
  if (share.status === 'pending' && !retry) return false;
  if (share.lastStageSent === stage) return false;
  // Later stages only follow a confirmation that went out.
  if (stage !== 'confirmed' && !share.lastStageSent) return false;
  return true;
};

type SaveShare = (orderId: string, updates: { shopperShare: ShopperShare }) => Promise<void>;

/**
 * Send one stage if it still needs sending, and keep the result on the order ("sent", or "failed" with the reason).
 * Marks the order "pending" first so a second save can't send the same stage twice.
 */
export const sendShopperStage = async (
  order: ShareableOrder,
  stage: ShopperShareStage,
  save: SaveShare,
  options: { retry?: boolean } = {},
): Promise<ShopperShare | null> => {
  if (!shouldSendShopperStage(order, stage, options.retry)) return null;
  const share = order.shopperShare as ShopperShare;
  const phone = order.customerPhoneE164 || normalizeShopperPhone(order.customerPhone);
  if (!phone) {
    const failed: ShopperShare = { ...share, status: 'failed', reason: order.customerPhone?.trim() ? 'invalid_phone' : 'no_phone' };
    await save(order.id, { shopperShare: failed });
    return failed;
  }

  await save(order.id, { shopperShare: { ...share, status: 'pending', reason: null } });
  const result = await requestShopperWhatsApp(order.id, stage);
  const next: ShopperShare = result.ok
    ? { ...share, status: 'sent', sentAt: new Date().toISOString(), reason: null, lastStageSent: stage }
    : { ...share, status: 'failed', reason: result.reason ?? 'unknown' };
  await save(order.id, { shopperShare: next });
  return next;
};

/**
 * The switch's new value on an order being edited. Turning it off stops future updates (it can't recall a message
 * already sent) and keeps what was sent. Turning it on again never resends a stage that already went out.
 */
export const nextEditShopperShare = (previous: ShopperShare | undefined, enabled: boolean): ShopperShare => {
  if (!enabled) return { ...(previous ?? {}), enabled: false, status: 'off' };
  if (previous?.enabled) return previous;
  return { ...(previous ?? {}), enabled: true, status: previous?.lastStageSent ? 'sent' : 'off', reason: null };
};
