import { useEffect, useState } from 'react';
import useAuthStore from '@/lib/state/auth-store';
import { getFyllPrintQueue, subscribeFyllPrintQueue } from '@/lib/fyll-print-queue';

/** How many items are waiting in the Fyll Print queues (shipping + product) on this device. */
export function useFyllPrintQueueCount(): number {
  const businessId = useAuthStore((s) => s.businessId ?? s.currentUser?.businessId ?? null);
  const [count, setCount] = useState<number>(0);
  useEffect(() => {
    let active = true;
    const refresh = () => {
      void getFyllPrintQueue(businessId).then((queue) => {
        if (active) setCount(queue.shipping.length + queue.inventory.length);
      });
    };
    refresh();
    const unsubscribe = subscribeFyllPrintQueue(refresh);
    return () => {
      active = false;
      unsubscribe();
    };
  }, [businessId]);
  return count;
}
