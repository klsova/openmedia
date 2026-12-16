import { useQuery } from '@tanstack/react-query';
import { Tabs } from 'expo-router/js-tabs';

import { BellIcon, FriendsIcon, HomeIcon, MeIcon } from '@/components/icons';
import { unreadCount } from '@/lib/api';
import { useUserId } from '@/lib/auth';
import { usePushNotifications } from '@/lib/push';
import { useColors } from '@/lib/theme';

export default function TabLayout() {
  const c = useColors();
  usePushNotifications(useUserId());
  const { data: unread } = useQuery({
    queryKey: ['notifications', 'unread'],
    queryFn: unreadCount,
    refetchInterval: 60_000,
  });
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.accent,
        tabBarInactiveTintColor: c.muted,
        tabBarStyle: { backgroundColor: c.bg, borderTopColor: c.border },
      }}>
      <Tabs.Screen
        name="index"
        options={{ title: 'Friends’ news', tabBarLabel: 'Feed', tabBarIcon: ({ color }) => <HomeIcon color={String(color)} /> }}
      />
      <Tabs.Screen
        name="friends"
        options={{ title: 'Friends', tabBarIcon: ({ color }) => <FriendsIcon color={String(color)} /> }}
      />
      <Tabs.Screen
        name="notifications"
        options={{
          title: 'Activity',
          tabBarBadge: unread ? unread : undefined,
          tabBarIcon: ({ color }) => <BellIcon color={String(color)} />,
        }}
      />
      <Tabs.Screen
        name="me"
        options={{ title: 'You', tabBarIcon: ({ color }) => <MeIcon color={String(color)} /> }}
      />
    </Tabs>
  );
}
