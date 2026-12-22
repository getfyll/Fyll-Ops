import { describe, expect, test } from 'bun:test';
import { canSendReviewLink, reviewEligibility, reviewReasonMessage, reviewSummary, reviewMessage, withWhatsappText, showsReviewSection, REVIEW_LINKS_LIVE } from '../src/lib/review-links';

describe('which orders get a review link', () => {
  test('delivered, completed and collected orders are ready', () => {
    for (const status of ['Delivered', 'delivered', 'Completed', 'Collected by customer', 'collected_by_customer', 'collected-by-customer']) {
      expect(reviewEligibility({ status })).toBe('ready');
    }
  });
  test('the tracking stage counts too', () => {
    expect(reviewEligibility({ status: 'Delivery Confirmation', trackingStage: 'delivered' })).toBe('ready');
    expect(reviewEligibility({ status: 'Dispatched', trackingStage: 'completed' })).toBe('ready');
  });
  test('refunded, part refunded and cancelled never show it', () => {
    for (const status of ['Refunded', 'Partial Refund', 'Part refunded', 'Cancelled', 'canceled']) {
      expect(reviewEligibility({ status, trackingStage: 'delivered' })).toBe('hidden');
    }
  });
  test('earlier orders show it greyed out', () => {
    for (const status of ['Processing', 'Dispatched', 'Payment approval', 'Quality Check', '']) {
      expect(reviewEligibility({ status, trackingStage: 'out-for-delivery' })).toBe('waiting');
    }
  });
});

describe('what the row says', () => {
  const now = new Date('2026-12-22T12:00:00Z');
  test('states', () => {
    expect(reviewSummary(null, now).title).toBe('Not asked yet');
    expect(reviewSummary({ status: 'none' }, now).title).toBe('Not asked yet');
    expect(reviewSummary({ status: 'link_made', linkCreatedAt: '2026-12-20T10:00:00Z' }, now).title).toBe('Link made 20 Dec');
    expect(reviewSummary({ status: 'reviewed', rating: 5 }, now).title).toBe('Reviewed');
    expect(reviewSummary({ status: 'partly_reviewed', rating: 4.5 }, now).title).toBe('Partly reviewed');
    expect(reviewSummary({ status: 'partly_reviewed', reviewed: 1, items: 2, rating: 4 }, now).title).toBe('1 of 2 products reviewed');
    expect(reviewSummary({ status: 'opted_out' }, now).title).toBe('Customer asked not to be asked');
  });

  test('only orders with something left to review can send', () => {
    expect(canSendReviewLink(null)).toBe(true);
    expect(canSendReviewLink({ status: 'link_made' })).toBe(true);
    expect(canSendReviewLink({ status: 'partly_reviewed' })).toBe(true);
    expect(canSendReviewLink({ status: 'reviewed' })).toBe(false);
    expect(canSendReviewLink({ status: 'opted_out' })).toBe(false);
  });
  test('every refusal has plain words', () => {
    for (const reason of ['not_delivered_yet', 'refunded', 'cancelled', 'nothing_to_review', 'opted_out', 'no_owner_email', 'store_key_taken', 'order_not_found', 'signed_out', null]) {
      expect(reviewReasonMessage(reason).length).toBeGreaterThan(10);
    }
  });
  test('is on now that Fyll Reviews is live', () => {
    expect(REVIEW_LINKS_LIVE).toBe(true);
  });
});

describe('the Review section', () => {
  test('shows on delivered orders only', () => {
    expect(showsReviewSection({ status: 'Delivered' })).toBe(true);
    expect(showsReviewSection({ status: 'Processing' })).toBe(false);
    expect(showsReviewSection({ status: 'Refunded', trackingStage: 'delivered' })).toBe(false);
  });
});

describe('the WhatsApp message', () => {
  test('greets the customer by first name, with the order number and link', () => {
    const text = reviewMessage({ customerName: 'Ada Obi', orderNumber: 'FYL-1001' }, 'https://r.example/x');
    expect(text.startsWith('Hi Ada 👋')).toBe(true);
    expect(text).toContain('Thank you for your order FYL-1001! 🛍️ Could you please leave us a quick review?');
    expect(text.endsWith('https://r.example/x')).toBe(true);
    expect(reviewMessage({}, 'u').startsWith('Hi there 👋')).toBe(true);
  });
  test('keeps the phone number and swaps the text', () => {
    expect(withWhatsappText('https://wa.me/2348012345678?text=old', 'Hi 👋')).toBe('https://wa.me/2348012345678?text=Hi%20%F0%9F%91%8B');
    expect(withWhatsappText('https://api.whatsapp.com/send?phone=234801&text=old', 'x')).toBe('https://api.whatsapp.com/send?phone=234801&text=x');
  });
});
