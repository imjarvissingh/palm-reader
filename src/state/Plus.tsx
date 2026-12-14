import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { checkPlay, verifierUrl, type Access } from '@/features/premium/entitlements';
import { india } from '@/lib/india';

const enabled = Platform.OS === 'android' && process.env.EXPO_PUBLIC_PLAY_BILLING === '1';
const endpoint = verifierUrl(process.env.EXPO_PUBLIC_PLAY_VERIFIER);
const initial: Access = enabled ? { status: 'checking' } : { status: 'preview' };
type Value = { access: Access; unlocked: boolean; price: string; busy: boolean; refresh: (buy?: boolean) => Promise<void> };
const Context = createContext<Value>({ access: initial, unlocked: !enabled, price: '', busy: false, refresh: async () => {} });

export function PlusProvider({ children }: { children: React.ReactNode }) {
  const [access, setAccess] = useState<Access>(initial);
  const [price, setPrice] = useState('');
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const refresh = useCallback(async (buy = false) => {
    if (!enabled || running.current) return;
    if (!india || !endpoint) { setAccess({ status: 'unavailable' }); return; }
    running.current = true;
    setBusy(true);
    setPrice('');
    try {
      const next = await checkPlay(india, endpoint, buy ? 'buy' : 'restore');
      setAccess(next);
      if (next.status === 'none' || next.status === 'cancelled') {
        const offer = await india.store('offer');
        if (offer.state === 'offer' && offer.value) setPrice(offer.value);
        else setAccess({ status: 'unavailable' });
      }
    } catch { setAccess({ status: 'unavailable' }); }
    finally { running.current = false; setBusy(false); }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    void refresh();
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') void refresh(); });
    return () => sub.remove();
  }, [refresh]);

  useEffect(() => {
    if (access.status !== 'active' && access.status !== 'pending' && access.status !== 'unavailable') return;
    const delay = access.status === 'active' ? Math.max(0, Math.min(3600000, access.expiresAt - Date.now())) : 120000;
    const timeout = setTimeout(() => {
      if (access.status === 'active' && access.expiresAt <= Date.now()) setAccess({ status: 'checking' });
      if (AppState.currentState === 'active') void refresh();
    }, delay);
    return () => clearTimeout(timeout);
  }, [access, refresh]);

  const unlocked = access.status === 'preview' || (access.status === 'active' && access.expiresAt > Date.now());
  return <Context.Provider value={{ access, price, busy, refresh, unlocked }}>{children}</Context.Provider>;
}

export const usePlus = () => useContext(Context);
