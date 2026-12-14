import Constants from 'expo-constants';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Linking, Platform } from 'react-native';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { PalmLanguage, useHindi } from '@/components/PalmLanguage';
import { Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import { Eyebrow } from '@/components/ui';
import { usePlus } from '@/state/Plus';

export default function Premium() {
  const { price, access, busy, refresh } = usePlus();
  const hi = useHindi();
  const [manual, setManual] = useState(false);
  const t = (en: string, hindi: string) => hi ? hindi : en;
  const status = {
    preview: t('Free preview. Purchases are off. No payment will be taken.', 'निःशुल्क पूर्वावलोकन। खरीदारी बंद है। कोई शुल्क नहीं लगेगा।'),
    checking: t('Checking your Play subscription…', 'सदस्यता की जाँच हो रही है…'),
    none: t('No active subscription found.', 'कोई सक्रिय सदस्यता नहीं मिली।'),
    cancelled: t('Checkout cancelled.', 'खरीद रद्द की गई।'),
    pending: t('Payment is pending. Wait for Play to confirm before trying again.', 'भुगतान लंबित है। Google Play की पुष्टि का इंतज़ार करें।'),
    unavailable: t('Could not confirm access or the India plan. Check Google Play and restore before buying again.', 'जाँच पूरी नहीं हुई। दोबारा खरीदने से पहले Google Play में देखें और सदस्यता बहाल करें।'),
    active: t('Lunara Plus is active.', 'लुनारा प्लस सक्रिय है।'),
  };
  const manage = async () => {
    const pkg = Constants.expoConfig?.android?.package;
    try {
      await Linking.openURL('https://play.google.com/store/account/subscriptions' +
        (pkg ? '?sku=lunara_plus&package=' + encodeURIComponent(pkg) : ''));
    } catch { setManual(true); }
  };
  return (
    <Screen testID="premium" edgeTop={false}>
      <PalmLanguage />
      <Eyebrow>{t('Lunara Plus · India', 'लुनारा प्लस · भारत')}</Eyebrow>
      <Text variant="title">{t('See how your hands differ', 'दोनों हथेलियों का फ़र्क समझें')}</Text>
      <Card glow>
        <Text variant="heading" tone="gold">{price || '₹4'}{t(' per month', ' हर महीने')}</Text>
        <Text>{t('Compare saved palms line by line and get a new daily reflection based on your answers.', 'सहेजी हुई हथेलियों की हर रेखा की तुलना करें और अपने जवाबों के आधार पर रोज़ एक नया विचार पाएँ।')}</Text>
        <Text variant="bodySmall" tone="muted">{t('The seven-line reading, history and deletion stay free.', 'सात रेखाओं का विवरण, इतिहास और उसे हटाने की सुविधा हमेशा मुफ़्त हैं।')}</Text>
        <Text variant="bodySmall">{t('On Google Play, the first charge is due at purchase. The plan renews monthly until cancelled in Google Play. No trial. Deleting the app or your readings does not cancel it.', 'Google Play पर खरीदते समय पहला भुगतान होगा। रद्द करने तक हर महीने शुल्क लगेगा। कोई ट्रायल नहीं है। ऐप या विवरण हटाने से सदस्यता रद्द नहीं होती।')}</Text>
      </Card>
      <Text accessibilityLiveRegion="polite">{status[access.status]}</Text>
      {access.status === 'active' && <Text tone="muted">
        {access.renewal === 'grace' ? t('Update your payment method in Google Play.', 'Google Play में भुगतान का तरीका बदलें।')
          : (access.renewal === 'ending' ? t('Access ends ', 'सदस्यता समाप्त होगी ') : t('Access verified until ', 'सदस्यता की पुष्टि इस दिन तक हुई ')) +
            new Date(access.expiresAt).toLocaleDateString(hi ? 'hi-IN' : 'en-IN')}
      </Text>}
      {price && !busy && (access.status === 'none' || access.status === 'cancelled') ?
        <Button testID="subscribe" label={t('Subscribe · ' + price + '/month', 'सदस्यता लें · ' + price + ' प्रति माह')} onPress={() => void refresh(true)} /> : null}
      {access.status !== 'preview' && <>
        <Button label={t('Restore purchases', 'सदस्यता बहाल करें')} variant="secondary" loading={busy} onPress={() => void refresh()} />
        <Button label={t('Manage or cancel in Google Play', 'Google Play में देखें या रद्द करें')} variant="ghost" onPress={manage} />
        {manual && <Text>Google Play → {t('Profile → Payments & subscriptions → Subscriptions', 'प्रोफ़ाइल → पेमेंट और सदस्यताएँ → सदस्यताएँ')}</Text>}
      </>}
      {Platform.OS !== 'android' && <Text tone="muted">{t('The India subscription is planned for Android.', 'भारतीय सदस्यता Android के लिए है।')}</Text>}
      <Button label={t('Back', 'वापस')} variant="secondary" onPress={() => router.back()} />
    </Screen>
  );
}
