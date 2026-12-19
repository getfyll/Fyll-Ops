// "Fyll grows with you": what a new owner picks at sign-up decides which tools they start with.
// Pure (no Supabase or store imports) so it can be tested with bun.
import type { AppMode } from '@/lib/app-mode';
import type { BusinessFeatureKey, MerchantFeatureSwitches } from '@/lib/feature-access';

export type StartGoal = 'pay' | 'shop' | 'stock' | 'all';

// Tools a focused start hides. Home, Orders, Inventory, Payments, Customers and Insights are always on.
// Owners turn any of these back on in Settings → Features; nothing is deleted.
export const FOCUSED_START_OFF: BusinessFeatureKey[] = [
  'storefront', 'delivery', 'returns', 'fyllPrint', 'tasks', 'cases', 'finance', 'announcements', 'threads',
];

export type StartPlan = { appMode: AppMode; enabledFeatures: MerchantFeatureSwitches };

export function planForGoals(goals: readonly StartGoal[]): StartPlan {
  const picked = new Set(goals);
  // Nothing picked, or only "Get paid": the free, simple Fyll Lite.
  if (picked.size === 0 || (picked.size === 1 && picked.has('pay'))) return { appMode: 'lite', enabledFeatures: {} };
  // "Run everything": the full Fyll Ops with every tool on.
  if (picked.has('all')) return { appMode: 'full', enabledFeatures: {} };
  const enabledFeatures: MerchantFeatureSwitches = Object.fromEntries(FOCUSED_START_OFF.map((key) => [key, false]));
  if (picked.has('shop')) enabledFeatures.storefront = true;
  return { appMode: 'full', enabledFeatures };
}

/** Picking "Run everything" clears the others; picking anything else clears "Run everything". */
export function toggleGoal(goals: readonly StartGoal[], goal: StartGoal): StartGoal[] {
  if (goals.includes(goal)) return goals.filter((g) => g !== goal);
  if (goal === 'all') return ['all'];
  return [...goals.filter((g) => g !== 'all'), goal];
}
