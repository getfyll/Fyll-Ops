import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { supabase } from '@/lib/supabase';
import { REVIEW_LINKS_DEMO, REVIEW_LINKS_LIVE, type OrderReviewState, type ReviewLinkResult } from '@/lib/review-links';

// Calls Fyll Reviews (reviews-api) as the signed-in person: we send their access token, and
// Fyll Reviews checks the order belongs to their business. Only the order id is sent.

export class ReviewLinkError extends Error {
  reason: string | null;
  state: OrderReviewState | null;
  constructor(reason: string | null, state: OrderReviewState | null) {
    super(reason ?? 'review_link_failed');
    this.reason = reason;
    this.state = state;
  }
}

type Answer = { ok?: boolean; error?: string; state?: OrderReviewState } & Record<string, unknown>;

// Called with fetch, not supabase.functions.invoke: Fyll Reviews only allows the Content-Type and
// Authorization headers from browsers, and invoke adds apikey and x-client-info, so the browser blocked it.
const REVIEWS_API_URL = `${(Constants.expoConfig?.extra?.supabaseUrl ?? process.env.EXPO_PUBLIC_SUPABASE_URL ?? '').replace(/\/$/, '')}/functions/v1/reviews-api`;

async function callReviews(body: Record<string, unknown>): Promise<Answer> {
  const { data: session } = await supabase.auth.getSession();
  const token = session.session?.access_token;
  if (!token) throw new ReviewLinkError('signed_out', null);
  let answer: Answer | null = null;
  try {
    const response = await fetch(REVIEWS_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
    // A refusal (409 nothing_to_review, 404 order_not_found…) still has a JSON body with the reason.
    answer = (await response.json().catch(() => null)) as Answer | null;
  } catch {
    throw new ReviewLinkError(null, null);
  }
  if (!answer?.ok) throw new ReviewLinkError(answer?.error ?? null, answer?.state ?? null);
  return answer;
}

export async function fetchReviewLink(orderId: string): Promise<ReviewLinkResult> {
  if (REVIEW_LINKS_DEMO) return pretendLink(orderId);
  const answer = await callReviews({ action: 'ops_review_link', orderId });
  if (typeof answer.url !== 'string' || typeof answer.message !== 'string') throw new ReviewLinkError(null, null);
  return {
    url: answer.url,
    message: answer.message,
    whatsappUrl: typeof answer.whatsappUrl === 'string' ? answer.whatsappUrl : null,
    storeCreated: answer.storeCreated === true,
    state: answer.state ?? { status: 'link_made' },
  };
}

export async function fetchReviewStatuses(orderIds: string[]): Promise<Record<string, OrderReviewState>> {
  if (REVIEW_LINKS_DEMO) return pretendStatuses(orderIds);
  const answer = await callReviews({ action: 'ops_review_status', orderIds: orderIds.slice(0, 50) });
  // { ok, orders: { [orderId]: state } }; another business's orders are left out.
  return (answer.orders ?? {}) as Record<string, OrderReviewState>;
}

const statusKey = (orderId: string) => ['review-link-status', orderId] as const;

// One order's review status, only for orders that can have one, and only once Fyll Reviews is live.
export function useOrderReviewStatus(orderId: string, enabled: boolean) {
  return useQuery({
    queryKey: statusKey(orderId),
    queryFn: async () => (await fetchReviewStatuses([orderId]))[orderId] ?? { status: 'none' as const },
    enabled: REVIEW_LINKS_LIVE && enabled && Boolean(orderId),
    staleTime: 60_000,
    retry: 1,
  });
}

// Makes (or fetches again: Fyll Reviews keeps one link per order) the review link.
export function useOrderReviewLink(orderId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => fetchReviewLink(orderId),
    onSuccess: (result) => queryClient.setQueryData(statusKey(orderId), result.state),
    onError: (error) => {
      if (error instanceof ReviewLinkError && error.state) queryClient.setQueryData(statusKey(orderId), error.state);
    },
  });
}

// ───────── Pretend answers (REVIEW_LINKS_DEMO only) ─────────
// Each order gets a steady made-up state from its id, so different orders show different states.
const pretend = new Map<string, OrderReviewState>();
let pretendStoreMade = false;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function pretendStart(orderId: string): OrderReviewState {
  let hash = 0;
  for (const ch of orderId) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const day = new Date(Date.now() - 2 * 864e5).toISOString();
  switch (hash % 6) {
    case 1: return { status: 'link_made', linkCreatedAt: day, reviewed: 0, items: 1, rating: null };
    case 2: return { status: 'reviewed', linkCreatedAt: day, reviewed: 1, items: 1, rating: 5 };
    case 3: return { status: 'partly_reviewed', linkCreatedAt: day, reviewed: 1, items: 2, rating: 4 };
    case 4: return { status: 'opted_out', reason: 'opted_out', rating: null };
    default: return { status: 'none', reviewed: 0, items: 1, rating: null };
  }
}

const pretendState = (orderId: string) => pretend.get(orderId) ?? pretendStart(orderId);

async function pretendStatuses(orderIds: string[]) {
  await wait(400);
  return Object.fromEntries(orderIds.map((id) => [id, pretendState(id)]));
}

async function pretendLink(orderId: string): Promise<ReviewLinkResult> {
  await wait(700);
  const current = pretendState(orderId);
  if (current.status === 'reviewed') throw new ReviewLinkError('nothing_to_review', current);
  if (current.status === 'opted_out') throw new ReviewLinkError('opted_out', current);
  const state: OrderReviewState = current.status === 'none' ? { ...current, status: 'link_made', linkCreatedAt: new Date().toISOString() } : current;
  pretend.set(orderId, state);
  const url = `https://reviews.fyll.store/r/PRETEND-${orderId}`;
  const message = `Pretend message: ${url}`;
  const storeCreated = !pretendStoreMade;
  pretendStoreMade = true;
  // Every third order has "no phone number", to show that path too.
  const noPhone = orderId.length % 3 === 0;
  return { url, message, whatsappUrl: noPhone ? null : `https://wa.me/?text=${encodeURIComponent(message)}`, storeCreated, state };
}
