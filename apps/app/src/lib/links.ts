import * as Linking from 'expo-linking';
import { Platform } from 'react-native';

/** Public URL of the web app, used in invite links so they open anywhere. */
export function inviteUrl(code: string) {
  const base =
    process.env.EXPO_PUBLIC_APP_URL ||
    (Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : null);
  return base ? `${base.replace(/\/$/, '')}/invite/${code}` : Linking.createURL(`/invite/${code}`);
}
