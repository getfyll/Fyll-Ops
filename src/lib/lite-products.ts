// Fyll Lite's Products page: what the seller sells, saved from their bills, most sold first. No stock here: counting
// what is left is Fyll Ops. Pure, so it can be tested without the app.

type ProductLike = {
  id: string;
  name: string;
  productType?: string;
  isDiscontinued?: boolean;
  createdAt?: string;
  variants: { sellingPrice: number }[];
};
type OrderLike = {
  status?: string;
  orderDate?: string;
  createdAt?: string;
  items?: { productId: string; quantity: number }[];
};

export type LiteProduct = { id: string; name: string; price: number; timesSold: number; lastSoldMs: number };

const isCancelled = (status?: string) => /cancel|refund/i.test(status ?? '');

export function buildLiteProducts(products: ProductLike[], orders: OrderLike[]): LiteProduct[] {
  const sold = new Map<string, { count: number; last: number }>();
  orders.forEach((order) => {
    if (isCancelled(order.status)) return;
    const when = new Date(order.orderDate ?? order.createdAt ?? '').getTime() || 0;
    (order.items ?? []).forEach((item) => {
      const entry = sold.get(item.productId) ?? { count: 0, last: 0 };
      entry.count += Math.max(0, item.quantity || 0);
      entry.last = Math.max(entry.last, when);
      sold.set(item.productId, entry);
    });
  });
  return products
    .filter((product) => product.productType !== 'service' && !product.isDiscontinued && product.name.trim())
    .map((product) => ({
      id: product.id,
      name: product.name.trim(),
      price: product.variants[0]?.sellingPrice ?? 0,
      timesSold: sold.get(product.id)?.count ?? 0,
      lastSoldMs: sold.get(product.id)?.last ?? 0,
    }))
    .sort((a, b) => b.timesSold - a.timesSold || b.lastSoldMs - a.lastSoldMs || a.name.localeCompare(b.name));
}

export const soldLabel = (timesSold: number) => (timesSold === 0 ? 'Not sold yet' : timesSold === 1 ? 'Sold once' : `Sold ${timesSold}×`);

export const matchesProductSearch = (product: LiteProduct, query: string) => {
  const q = query.trim().toLowerCase();
  return !q || product.name.toLowerCase().includes(q);
};
