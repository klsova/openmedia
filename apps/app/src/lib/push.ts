import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { supabase } from './supabase';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

function projectId(): string | undefined {
  return (
    (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId ??
    Constants.easConfig?.projectId
  );
}

/** Asks for permission once and saves this phone's push token. Web and simulators are skipped. */
export async function registerForPush(userId: string) {
  if (Platform.OS === 'web' || !Device.isDevice) return;
  const id = projectId();
  if (!id) {
    console.warn('Push disabled: no EAS projectId in app config. Run `npx eas-cli init`.');
    return;
  }
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'Friends',
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  let { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
  if (status !== 'granted') return;

  const token = (await Notifications.getExpoPushTokenAsync({ projectId: id })).data;
  await supabase
    .from('push_tokens')
    .upsert({ token, user_id: userId, platform: Platform.OS as 'ios' | 'android' });
}

/** Register on sign-in and open the right screen when a notification is tapped. */
export function usePushNotifications(userId: string) {
  useEffect(() => {
    registerForPush(userId).catch((e) => console.warn('Push registration failed', e));
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data as { type?: string; post_id?: string | null };
      if (data.post_id) router.push(`/post/${data.post_id}`);
      else if (data.type === 'friend_request') router.push('/friends');
      else router.push('/notifications');
    });
    return () => sub.remove();
  }, [userId]);
}

export async function setPushEnabled(userId: string, enabled: boolean) {
  const { error } = await supabase.from('profiles').update({ push_enabled: enabled }).eq('id', userId);
  if (error) throw new Error(error.message);
}
