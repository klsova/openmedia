import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Pressable, View } from 'react-native';

import { Avatar, Card, Loading, Row, Screen, T } from '@/components/ui';
import { fetchNotifications, markNotificationsRead } from '@/lib/api';
import { space, useColors } from '@/lib/theme';
import { timeAgo } from '@/lib/time';
import type { NotificationRow } from '@/lib/types';

const TEXT: Record<NotificationRow['type'], string> = {
  friend_request: 'sent you a friend request',
  friend_accepted: 'is now your friend',
  comment: 'commented on your post',
  reply: 'replied to your comment',
  reaction: 'sent a heart to your post',
};

export default function Notifications() {
  const c = useColors();
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ['notifications', 'list'], queryFn: fetchNotifications });

  // Opening the tab marks everything read (after a short pause so the dots are visible first).
  useFocusEffect(
    useCallback(() => {
      list.refetch();
      const t = setTimeout(async () => {
        await markNotificationsRead().catch(() => {});
        qc.invalidateQueries({ queryKey: ['notifications', 'unread'] });
      }, 1500);
      return () => clearTimeout(t);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  const open = (n: NotificationRow) => {
    if (n.post_id) router.push(`/post/${n.post_id}`);
    else if (n.type === 'friend_request') router.push('/friends');
    else if (n.actor_profile) router.push(`/profile/${n.actor_profile.username}`);
  };

  return (
    <Screen>
      <T variant="title">Activity</T>
      <T muted>Only things your friends did with you. Nothing else.</T>
      {list.isLoading ? <Loading /> : null}
      {list.data?.length === 0 ? <T muted>Nothing yet.</T> : null}
      <Card style={{ padding: 0, gap: 0 }}>
        {(list.data ?? []).map((n, i) => (
          <Pressable key={n.id} onPress={() => open(n)}>
            <Row
              style={{
                padding: space.lg,
                borderTopWidth: i === 0 ? 0 : 1,
                borderTopColor: c.border,
              }}>
              <Avatar name={n.actor_profile?.display_name ?? '?'} path={n.actor_profile?.avatar_path} />
              <View style={{ flex: 1 }}>
                <T>
                  <T style={{ fontWeight: '600' }}>{n.actor_profile?.display_name ?? 'Someone'}</T> {TEXT[n.type]}
                </T>
                <T variant="small" muted>{timeAgo(n.created_at)}</T>
              </View>
              {!n.read_at ? (
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.accent }} />
              ) : null}
            </Row>
          </Pressable>
        ))}
      </Card>
    </Screen>
  );
}
