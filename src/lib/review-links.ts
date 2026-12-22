// Review links for one Ops order, sent by hand (for example on WhatsApp). Fyll Reviews makes the
// link (reviews-api: ops_review_link / ops_review_status); this file only decides what Ops shows.
// Agreed with the Fyll Reviews session on 22 Dec 2026: only delivered orders, every plan.

// Pretend mode for trying the buttons on this computer before Fyll Reviews is live: start Ops with
// EXPO_PUBLIC_REVIEW_LINKS_DEMO=1. Fyll Reviews is never called; answers are made up (review-links-api.ts).
export const REVIEW_LINKS_DEMO = process.env.EXPO_PUBLIC_REVIEW_LINKS_DEMO === '1';

// On since 22 Dec 2026, after testing on real orders. Set to false to hide the Review section everywhere.
export const REVIEW_LINKS_LIVE = true;

export type ReviewReason =
  | 'not_delivered_yet'
  | 'refunded'
  | 'cancelled'
  | 'nothing_to_review'
  | 'opted_out'
  | 'no_owner_email'
  | 'store_key_taken'
  | 'order_not_found'
  | 'signed_out';

export type ReviewStatus = 'none' | 'link_made' | 'partly_reviewed' | 'reviewed' | 'opted_out';

export type OrderReviewState = {
  status: ReviewStatus;
  eligible?: boolean;
  reason?: ReviewReason | null;
  linkCreatedAt?: string | null;
  reviewed?: number | null; // products reviewed so far
  items?: number | null; // products in the request (first 6 of the order)
  rating?: number | null;
};

export type ReviewLinkResult = {
  url: string;
  message: string;
  whatsappUrl: string | null;
  storeCreated: boolean;
  state: OrderReviewState;
};

// What the review row looks like for an order, worked out in Ops so the page doesn't wait on the
// network to know whether to show it. Fyll Reviews checks the same rules again before making a link.
export type ReviewEligibility = 'hidden' | 'waiting' | 'ready';

const squash = (value: string | null | undefined) => (value ?? '').toLowerCase().replace(/[\s_-]+/g, '');

const DELIVERED = new Set(['delivered', 'completed', 'collectedbycustomer']);
const REFUNDED = /refund/;
const CANCELLED = /cancel/;

export function reviewEligibility(order: { status?: string | null; trackingStage?: string | null }): ReviewEligibility {
  const status = squash(order.status);
  // Never ask an unhappy customer: refunded, part refunded or cancelled orders don't get the row at all.
  if (REFUNDED.test(status) || CANCELLED.test(status)) return 'hidden';
  if (DELIVERED.has(status) || DELIVERED.has(squash(order.trackingStage))) return 'ready';
  return 'waiting';
}

// Whether an order gets the Review section at all: only delivered ones, and only once Fyll Reviews is live.
export function showsReviewSection(order: { status?: string | null; trackingStage?: string | null }): boolean {
  return REVIEW_LINKS_LIVE && reviewEligibility(order) === 'ready';
}

// The headline and the line under it in the Review section.
export function reviewSummary(state: OrderReviewState | null | undefined, now = new Date()): { title: string; detail: string } {
  switch (state?.status) {
    case 'reviewed':
      return { title: 'Reviewed', detail: 'The customer reviewed everything in this order.' };
    case 'partly_reviewed':
      return {
        title: state.reviewed && state.items ? `${state.reviewed} of ${state.items} products reviewed` : 'Partly reviewed',
        detail: 'You can send the link again for the rest.',
      };
    case 'opted_out':
      return { title: 'Customer asked not to be asked', detail: 'Review links can’t be sent to this customer.' };
    case 'link_made': {
      const date = state.linkCreatedAt ? shortDate(state.linkCreatedAt, now) : '';
      return { title: date ? `Link made ${date}` : 'Link made', detail: 'Waiting on the customer. You can send it again if they missed it.' };
    }
    default:
      return { title: 'Not asked yet', detail: 'Send the customer a link to review what they bought.' };
  }
}

// The WhatsApp message, written in Ops so every business sends the same friendly words.
export function reviewMessage(order: { customerName?: string | null; orderNumber?: string | null }, url: string): string {
  const first = (order.customerName ?? '').trim().split(/\s+/)[0] ?? '';
  const orderNumber = (order.orderNumber ?? '').trim();
  return [
    `Hi ${first || 'there'} 👋`,
    '',
    `Thank you for your order${orderNumber ? ` ${orderNumber}` : ''}! 🛍️ Could you please leave us a quick review? It only takes a few seconds 😊`,
    '',
    url,
  ].join('\n');
}

// Puts our message into the WhatsApp link Fyll Reviews made, keeping its phone number.
export function withWhatsappText(whatsappUrl: string, message: string): string {
  const [base, query = ''] = whatsappUrl.split('?');
  const kept = query.split('&').filter((part) => part && !part.startsWith('text='));
  return `${base}?${[...kept, `text=${encodeURIComponent(message)}`].join('&')}`;
}

// What a refused request means, in words for the toast.
export function reviewReasonMessage(reason: string | null | undefined): string {
  switch (reason) {
    case 'not_delivered_yet':
      return 'Review links are available once the order is delivered.';
    case 'refunded':
      return 'This order was refunded, so there’s no review to ask for.';
    case 'cancelled':
      return 'This order was cancelled, so there’s no review to ask for.';
    case 'nothing_to_review':
      return 'The customer has already reviewed everything in this order.';
    case 'opted_out':
      return 'This customer asked not to be asked for reviews.';
    case 'no_owner_email':
      return 'Fyll Reviews needs the business owner’s email to switch reviews on. Add it in Settings, then try again.';
    case 'store_key_taken':
      return 'Fyll Reviews couldn’t set up this business’s review page. Contact Fyll support.';
    case 'order_not_found':
      return 'This order couldn’t be found. Refresh and try again.';
    case 'signed_out':
      return 'You’ve been signed out. Sign in again to make a review link.';
    default:
      return 'Couldn’t make the review link. Try again.';
  }
}

// Whether the buttons can make a link (a reviewed or opted-out order has nothing to send).
export function canSendReviewLink(state: OrderReviewState | null | undefined): boolean {
  return !state || state.status === 'none' || state.status === 'link_made' || state.status === 'partly_reviewed';
}

function shortDate(iso: string, now: Date) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const sameYear = date.getFullYear() === now.getFullYear();
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) });
}
