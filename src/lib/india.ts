import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

export type StoreAction = 'offer' | 'buy' | 'restore';
export interface StoreResponse {
  state: 'offer' | 'verify' | 'pending' | 'none' | 'cancelled' | 'owned' | 'unavailable';
  value?: string;
}
export interface IndiaBridge {
  store(action: StoreAction): Promise<StoreResponse>;
  luminance(jpeg: string): Promise<number[]>;
}
export const india = Platform.OS === 'android' ? requireOptionalNativeModule<IndiaBridge>('LunaraIndia') : null;
