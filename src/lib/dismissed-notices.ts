import { useCallback, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { storage } from '@/lib/storage';
import { supabase } from '@/lib/supabase';
import useAuthStore from '@/lib/state/auth-store';

// Notices and banners someone closed stay closed: on every device and after every log in.
// Each one is saved in the person's own account (their sign-in profile, so no table is needed)
// and on this device, so it is hidden at once even before the account answers or when offline.
//
// Keys are short and stable, e.g. 'console', 'setup:<businessId>', 'turnOn:<businessId>:<tool>'.

const ACCOUNT_FIELD = 'fyll_dismissed';
const LOCAL_PREFIX = 'fyll.notice.dismissed:';
const queryKeyFor = (userId: string) => ['dismissed-notices', userId] as const;

type DismissedMap = Record<string, number>;
const NEED_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const readAccount = async (): Promise<DismissedMap> => {
  const { data } = await supabase.auth.getUser();
  const raw = data.user?.user_metadata?.[ACCOUNT_FIELD];
  return raw && typeof raw === 'object' ? (raw as DismissedMap) : {};
};

// Saves run one after another, so two closes at once never overwrite each other.
let saveChain: Promise<void> = Promise.resolve();
const saveToAccount = (key: string, at: number): Promise<void> => {
  saveChain = saveChain.then(async () => {
    try {
      // Merge with the latest saved list so a close on another device is never lost.
      const latest = await readAccount();
      if (latest[key]) return;
      // Ticked "Needs you today" items go stale fast: forget them after 30 days to keep the list small.
      const kept = Object.fromEntries(Object.entries(latest).filter(([name, when]) => !name.startsWith('need:') || at - when < NEED_TTL_MS));
      await supabase.auth.updateUser({ data: { [ACCOUNT_FIELD]: { ...kept, [key]: at } } });
    } catch {
      // Saved on this device; it is copied to the account the next time the notice is read here.
    }
  });
  return saveChain;
};

// For code outside React Query (e.g. the What's new check).
export const isClosedInAccount = async (key: string): Promise<boolean> => {
  try {
    return !!(await readAccount())[key];
  } catch {
    return false;
  }
};
export const closeInAccount = (key: string): Promise<void> => saveToAccount(key, Date.now());

const localKey = (userId: string, key: string) => `${LOCAL_PREFIX}${userId}:${key}`;

// Everything this person has closed. Shared by every notice through one cached query.
export function useDismissedNotices() {
  const userId = useAuthStore((s) => s.currentUser?.id ?? '');
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: queryKeyFor(userId),
    enabled: !!userId,
    staleTime: Infinity,
    queryFn: async () => {
      try {
        return await readAccount();
      } catch {
        return {} as DismissedMap; // offline: fall back to what this device remembers
      }
    },
  });

  const dismiss = useCallback(async (key: string) => {
    if (!userId) return;
    const at = Date.now();
    queryClient.setQueryData<DismissedMap>(queryKeyFor(userId), (current) => ({ ...(current ?? {}), [key]: at }));
    await Promise.resolve(storage.setItem(localKey(userId, key), String(at))).catch(() => undefined);
    await saveToAccount(key, at);
  }, [queryClient, userId]);

  return { userId, ready: !userId || query.isFetched, account: query.data ?? {}, dismiss };
}

// One notice. `legacyDismissed` reads the older, device-only flag so nothing closed before comes back;
// whenever this device says closed but the account does not, the account is told.
export function useDismissedNotice(key: string | null, legacyDismissed?: () => Promise<boolean>) {
  const { userId, ready, account, dismiss } = useDismissedNotices();
  const local = useQuery({
    queryKey: ['dismissed-notice-local', userId, key ?? ''],
    enabled: !!userId && !!key,
    staleTime: Infinity,
    queryFn: async () => {
      if (!key) return false;
      const saved = await Promise.resolve(storage.getItem(localKey(userId, key))).catch(() => null);
      if (saved) return true;
      return legacyDismissed ? await legacyDismissed().catch(() => false) : false;
    },
  });

  const inAccount = !!key && !!account[key];
  const dismissed = inAccount || local.data === true;
  const needsCopy = !!key && ready && local.data === true && !inAccount;
  useEffect(() => {
    if (needsCopy && key) void dismiss(key);
  }, [needsCopy, key, dismiss]);

  const close = useCallback(() => {
    if (key) void dismiss(key);
  }, [dismiss, key]);

  return { ready: !key || (ready && local.isFetched), dismissed, dismiss: close };
}
