import { CormorantGaramond_600SemiBold, CormorantGaramond_700Bold, useFonts } from '@expo-google-fonts/cormorant-garamond';
import { Stack, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { initialWindowMetrics, SafeAreaProvider } from 'react-native-safe-area-context';
import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { EmptyState } from '@/components/ui';
import { AppStateProvider, useApp } from '@/state/AppState';
import { PlusProvider } from '@/state/Plus';
import { PalmDraftProvider } from '@/state/palmDraft';
import { colors, fonts } from '@/theme/tokens';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

function RootStack() {
  const { state } = useApp();
  const [fontsLoaded, fontError] = useFonts({ CormorantGaramond_600SemiBold, CormorantGaramond_700Bold });
  const ready = state.hydrated && (fontsLoaded || !!fontError);

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync().catch(() => undefined);
  }, [ready]);

  if (!ready) return null;

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.text,
        headerTitleStyle: { fontFamily: fonts.displaySemi, fontSize: 22 },
        headerShadowVisible: false,
        headerBackButtonDisplayMode: 'minimal',
        contentStyle: { backgroundColor: colors.bg },
        animation: 'slide_from_right',
      }}
    >
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="onboarding" options={{ headerShown: false, gestureEnabled: false }} />
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="palm/start" options={{ title: 'New reading' }} />
      <Stack.Screen name="palm/capture" options={{ title: 'Palm photo', headerShown: false }} />
      <Stack.Screen name="palm/questions" options={{ title: 'Your lines' }} />
      <Stack.Screen name="palm/generating" options={{ headerShown: false, gestureEnabled: false }} />
      <Stack.Screen name="reading/[id]" options={{ title: 'Your reading' }} />
      <Stack.Screen name="history" options={{ title: 'Reading history' }} />
      <Stack.Screen name="sign/[id]" options={{ title: '' }} />
      <Stack.Screen name="tools/compatibility" options={{ title: 'Compatibility' }} />
      <Stack.Screen name="tools/numerology" options={{ title: 'Numerology' }} />
      <Stack.Screen name="tools/dreams" options={{ title: 'Dream meanings' }} />
      <Stack.Screen name="tools/moon" options={{ title: 'Moon calendar' }} />
      <Stack.Screen name="tools/vedic" options={{ title: 'Vedic astrology' }} />
      <Stack.Screen name="tools/chinese" options={{ title: 'Chinese zodiac' }} />
      <Stack.Screen name="tools/tarot" options={{ title: 'Yes or no tarot' }} />
      <Stack.Screen name="learn/index" options={{ title: 'Learn' }} />
      <Stack.Screen name="learn/[id]" options={{ title: '' }} />
      <Stack.Screen name="legal/privacy" options={{ title: 'Privacy' }} />
      <Stack.Screen name="legal/terms" options={{ title: 'Terms & disclaimer' }} />
      <Stack.Screen name="premium" options={{ title: 'Lunara Plus', presentation: 'modal' }} />
      <Stack.Screen name="edit-profile" options={{ title: 'Your details' }} />
      <Stack.Screen name="+not-found" options={{ title: 'Not found' }} />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <AppStateProvider>
        <PalmDraftProvider>
          <StatusBar style="light" />
          <PlusProvider><RootStack /></PlusProvider>
        </PalmDraftProvider>
      </AppStateProvider>
    </SafeAreaProvider>
  );
}

// Rendered by Expo Router in place of the app when a screen throws, so the user is never left on a
// blank screen or a stuck splash. The error itself is not logged: it can contain personal data.
export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  useEffect(() => {
    void SplashScreen.hideAsync().catch(() => undefined);
  }, []);
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <StatusBar style="light" />
      <Screen testID="error-boundary">
        <EmptyState
          icon="cloudy-night-outline"
          title="Something went wrong"
          body="Lunara hit an unexpected problem. Your readings are still saved on this device."
          action={<Button label="Try again" onPress={() => void retry()} />}
        />
      </Screen>
    </SafeAreaProvider>
  );
}
