import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { PostCard } from '@/components/post-card';
import { Avatar, Button, Card, ErrorText, Loading, Row, Screen, T } from '@/components/ui';
import {
  PAGE_SIZE,
  blockUser,
  fetchProfileByUsername,
  fetchUserPosts,
  isMuted,
  setMuted,
  unfriend,
} from '@/lib/api';
import { useUserId } from '@/lib/auth';
import { space } from '@/lib/theme';
import type { Profile } from '@/lib/types';

export default function ProfileScreen() {
  const { username } = useLocalSearchParams<{ username: string }>();
  const me = useUserId();
  const qc = useQueryClient();
  const profile = useQuery({
    queryKey: ['profile', username],
    queryFn: () => fetchProfileByUsername(username) as Promise<Profile | null>,
  });
  const p = profile.data;
  const isMe = p?.id === me;

  const posts = useInfiniteQuery({
    queryKey: ['posts', 'user', p?.id],
    enabled: !!p,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => fetchUserPosts(p!.id, pageParam),
    getNextPageParam: (last) => (last.length < PAGE_SIZE ? undefined : last[last.length - 1].created_at),
  });

  const muted = useQuery({
    queryKey: ['muted', me, p?.id],
    enabled: !!p && !isMe,
    queryFn: () => isMuted(me, p!.id),
  });
  const mute = useMutation({
    mutationFn: (on: boolean) => setMuted(me, p!.id, on),
    onSuccess: () => qc.invalidateQueries(),
  });
  const [confirm, setConfirm] = useState<null | 'unfriend' | 'block'>(null);
  const drop = useMutation({
    mutationFn: () => (confirm === 'block' ? blockUser(p!.id) : unfriend(p!.id)),
    onSuccess: () => {
      qc.invalidateQueries();
      router.back();
    },
  });

  if (profile.isLoading) return <Loading />;
  if (!p)
    return (
      <Screen>
        <T muted>You can only see profiles of your friends.</T>
      </Screen>
    );

  const all = posts.data?.pages.flat() ?? [];

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: p.display_name }} />
      <Row>
        <Avatar name={p.display_name} path={p.avatar_path} size={72} />
        <View style={{ flex: 1 }}>
          <T variant="title">{p.display_name}</T>
          <T muted>@{p.username}{p.city ? ` · ${p.city}` : ''}</T>
        </View>
      </Row>
      {p.bio ? <T>{p.bio}</T> : null}

      {!isMe ? (
        <Card>
          <Row style={{ flexWrap: 'wrap' }}>
            <Button
              kind="secondary"
              title={muted.data ? 'Unmute' : 'Mute in feed'}
              onPress={() => mute.mutate(!muted.data)}
            />
            <Button kind="ghost" title="Unfriend" onPress={() => setConfirm('unfriend')} />
            <Button kind="danger" title="Block" onPress={() => setConfirm('block')} />
          </Row>
          {muted.data ? (
            <T variant="small" muted>Muted: you stay friends, but their posts won’t show in your feed. They aren’t told.</T>
          ) : null}
          {confirm ? (
            <View style={{ gap: space.sm }}>
              <T variant="small">
                {confirm === 'block'
                  ? `Block ${p.display_name}? You’ll stop being friends and won’t see each other. They aren’t told.`
                  : `Unfriend ${p.display_name}? They aren’t told, but you’ll stop seeing each other’s posts.`}
              </T>
              <Row>
                <Button kind="danger" title={confirm === 'block' ? 'Block' : 'Unfriend'} onPress={() => drop.mutate()} loading={drop.isPending} />
                <Button kind="ghost" title="Cancel" onPress={() => setConfirm(null)} />
              </Row>
              <ErrorText error={drop.error} />
            </View>
          ) : null}
        </Card>
      ) : null}

      {all.map((post) => (
        <PostCard key={post.id} post={post} me={me} />
      ))}
      {posts.isSuccess && all.length === 0 ? <T muted>No posts yet.</T> : null}
      {posts.hasNextPage ? (
        <Button kind="secondary" title="Show older posts" onPress={() => posts.fetchNextPage()} loading={posts.isFetchingNextPage} />
      ) : null}
    </Screen>
  );
}
