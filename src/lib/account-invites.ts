import { supabase } from './supabase';

// "Invite past customers": Fyll Store emails each recent buyer once, in the store's name, to say their orders are
// waiting in a free Fyll account. Fyll Store picks who gets it (last 90 days, has an email, no Fyll account yet,
// never invited by this store, not opted out) and always uses the caller's own business from their login.

export type AccountInviteStats = {
  eligible: number;
  sent: number;
  joined: number;
  optedOut: number;
  lastSentAt: string | null;
};

// In a send reply, `sent` is this batch only and `eligible` is how many are left.
export type AccountInviteBatch = { batchSent: number; failed: number; eligible: number };

export class AccountInviteError extends Error {
  reason: string;
  constructor(reason: string) {
    super(reason);
    this.reason = reason;
  }
}

export const accountInvitesQueryKey = (businessId: string | null | undefined) => ['account-invites', businessId ?? ''] as const;

const REASON_TEXT: Record<string, string> = {
  unauthorized: 'Sign in again to send invites.',
  no_storefront: 'Set up your storefront first. Invites link to your store.',
  failed: "Couldn't send invites right now. Try again in a minute.",
};

export const describeAccountInviteError = (error: unknown) => {
  const reason = error instanceof AccountInviteError ? error.reason : 'failed';
  return REASON_TEXT[reason] ?? REASON_TEXT.failed;
};

const count = (value: unknown) => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.floor(number) : 0;
};

const call = async (mode: 'preview' | 'send'): Promise<Record<string, unknown>> => {
  const { data, error } = await supabase.functions.invoke('send-order-email', {
    body: { type: 'invite_past_customers', mode },
  });
  if (error) {
    const status = (error as { context?: { status?: number } }).context?.status;
    throw new AccountInviteError(status === 401 || status === 403 ? 'unauthorized' : 'failed');
  }
  // Anything but a JSON { ok } reply (an older function, a plain "ok") is not an answer we can use.
  if (!data || typeof data !== 'object' || typeof (data as { ok?: unknown }).ok !== 'boolean') throw new AccountInviteError('failed');
  const result = data as Record<string, unknown>;
  if (result.ok !== true) throw new AccountInviteError(typeof result.reason === 'string' && result.reason ? result.reason : 'failed');
  return result;
};

const readStats = (result: Record<string, unknown>): AccountInviteStats => ({
  eligible: count(result.eligible),
  sent: count(result.sent),
  joined: count(result.joined),
  optedOut: count(result.optedOut),
  lastSentAt: typeof result.lastSentAt === 'string' && result.lastSentAt ? result.lastSentAt : null,
});

/** How many buyers can be invited, and how earlier invites went. */
export const fetchAccountInviteStats = async () => readStats(await call('preview'));

/** Send one batch (up to 50). `batchSent` is this batch only; `eligible` is how many are left. */
export const sendAccountInviteBatch = async (): Promise<AccountInviteBatch> => {
  const result = await call('send');
  return { batchSent: count(result.sent), failed: count(result.failed), eligible: count(result.eligible) };
};

/**
 * Send every batch: keep going while buyers are left and the last batch sent at least one email (a batch that sends
 * none would only repeat). Reports the running total after each batch. Returns how many were sent in all.
 */
export const sendAllAccountInvites = async (onProgress: (sentSoFar: number) => void): Promise<number> => {
  let total = 0;
  // A hard stop well past any real list (5,000 buyers), in case the function never reports 0 left.
  for (let round = 0; round < 100; round += 1) {
    const batch = await sendAccountInviteBatch();
    total += batch.batchSent;
    onProgress(total);
    if (batch.eligible <= 0 || batch.batchSent <= 0) break;
  }
  return total;
};

// The shopper reward the invite can offer: Fyll Store adds "₦1,000 off your next order" for buyers with a delivered
// order when the store has the reward switched on (businesses.data.storefrontShopperReward).
export const SHOPPER_REWARD_AMOUNT = 1000;

export type InviteShopperReward = { amount: number; minSubtotal: number };

export const inviteShopperRewardQueryKey = (businessId: string | null | undefined) => ['account-invites', 'reward', businessId ?? ''] as const;

export const fetchInviteShopperReward = async (businessId: string): Promise<InviteShopperReward | null> => {
  const { data, error } = await supabase.from('businesses').select('data').eq('id', businessId).maybeSingle();
  if (error) throw error;
  const reward = ((data?.data as Record<string, unknown> | null)?.storefrontShopperReward ?? null) as { enabled?: unknown; minSubtotal?: unknown } | null;
  if (reward?.enabled !== true) return null;
  return { amount: SHOPPER_REWARD_AMOUNT, minSubtotal: count(reward.minSubtotal) };
};

export const formatNaira = (amount: number) => `₦${Math.round(amount).toLocaleString('en-NG')}`;
