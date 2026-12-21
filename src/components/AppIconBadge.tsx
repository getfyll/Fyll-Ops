import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { setAppIconBadge } from '@/lib/app-icon-badge';
import { POLL_MS } from '@/lib/polling';
import useAuthStore from '@/lib/state/auth-store';
import { supabase } from '@/lib/supabase';
import { UNREAD_WINDOW_MS } from '@/lib/supabase/collaboration';

// Mirrors unread notifications (last 3 days, like the Home bell) onto the installed app's icon. Draws nothing.
export function AppIconBadge() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const businessId = useAuthStore((s) => s.businessId);
  const userId = useAuthStore((s) => s.currentUser?.id ?? null);
  const enabled = Boolean(isAuthenticated && businessId && userId);

  const { data: count, refetch } = useQuery({
    // Starts like the Home bell's key, so marking notifications as read refreshes this too.
    queryKey: ['collaboration-notifications', businessId, 'icon-badge', userId],
    enabled,
    queryFn: async (): Promise<number> => {
      const { count: unread, error } = await supabase
        .from('collaboration_notifications')
        .select('id', { count: 'exact', head: true })
        .eq('business_id', businessId!)
        .eq('user_id', userId!)
        .eq('is_read', false)
        .gte('created_at', new Date(Date.now() - UNREAD_WINDOW_MS).toISOString());
      if (error) throw error;
      return unread ?? 0;
    },
    refetchInterval: POLL_MS.badges,
  });

  useEffect(() => {
    if (!enabled) void setAppIconBadge(null);
    else if (count !== undefined) void setAppIconBadge(count);
  }, [enabled, count]);

  // Back in the app: fetch again and re-apply, since a push may have raised the number while it was closed.
  useEffect(() => {
    if (!enabled) return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      void refetch().then((result) => {
        if (result.data !== undefined) void setAppIconBadge(result.data);
      });
    });
    return () => subscription.remove();
  }, [enabled, refetch]);

  return null;
}
