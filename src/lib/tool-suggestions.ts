import type { BusinessFeatureAccess, BusinessFeatureKey } from './feature-access';

// "Turn this on?" nudges: Fyll grows with you. Pure, so it can be tested without the app.
export type ToolStats = { orders: number; products: number; customers: number; team: number };

export type ToolSuggestion = {
  key: BusinessFeatureKey;
  title: string;
  body: string;
  isMet: (s: ToolStats) => boolean;
};

// In priority order: the first one that fits is shown, one at a time.
export const TOOL_SUGGESTIONS: ToolSuggestion[] = [
  { key: 'storefront', title: 'Turn on your online shop?', body: 'You have a good range of products. Share one link and let customers order themselves.', isMet: (s) => s.products >= 10 },
  { key: 'delivery', title: 'Turn on Delivery?', body: 'You are getting busy. Track who is delivering what, and when it arrives.', isMet: (s) => s.orders >= 20 },
  { key: 'tasks', title: 'Turn on Tasks?', body: 'You have a team now. Give jobs to people and see what is done.', isMet: (s) => s.team >= 2 },
  { key: 'threads', title: 'Turn on Threads?', body: 'Chat with your team right on an order, instead of on WhatsApp.', isMet: (s) => s.team >= 2 },
  { key: 'finance', title: 'Turn on Finance?', body: 'See your sales, costs and profit in one place.', isMet: (s) => s.orders >= 30 },
  { key: 'cases', title: 'Turn on Cases?', body: 'Keep track of customer complaints until they are sorted.', isMet: (s) => s.customers >= 30 },
  { key: 'returns', title: 'Turn on Returns?', body: 'Handle items customers send back, without losing track.', isMet: (s) => s.orders >= 40 },
];

export function pickToolSuggestion(
  stats: ToolStats,
  access: BusinessFeatureAccess,
  platformAccess: BusinessFeatureAccess,
  dismissed: ReadonlySet<string>,
): ToolSuggestion | null {
  return TOOL_SUGGESTIONS.find((s) => !access[s.key] && platformAccess[s.key] && !dismissed.has(s.key) && s.isMet(stats)) ?? null;
}
