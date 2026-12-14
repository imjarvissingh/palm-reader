import React from 'react';
import { Segmented } from '@/components/ui';
import { useApp } from '@/state/AppState';

export function useHindi() {
  return useApp().state.settings.palmLanguage === 'hi';
}
export function PalmLanguage() {
  const { state, dispatch } = useApp();
  return (
    <Segmented<'en' | 'hi'>
      items={[{ id: 'en', label: 'English' }, { id: 'hi', label: 'हिन्दी' }]}
      value={state.settings.palmLanguage ?? 'en'}
      onChange={(palmLanguage) => dispatch({ type: 'updateSettings', settings: { palmLanguage } })}
    />
  );
}
