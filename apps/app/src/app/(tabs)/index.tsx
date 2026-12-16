import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, RefreshControl, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PlusIcon } from '@/components/icons';
import { PostCard } from '@/components/post-card';
import { Button, Card, ErrorText, Loading, Row, T } from '@/components/ui';
import { PAGE_SIZE, fetchFeedPage, fetchFriends, getLastSeen, setLastSeen } from '@/lib/api';
import { useUserId } from '@/lib/auth';
import { MAX_WIDTH, space, useColors } from '@/lib/theme';
import type { Post } from '@/lib/types';

/** How many already-seen posts to show under "You're all caught up". */
const SEEN_TAIL = 5;

type Item =
  | { kind: 'post'; post: Post; dimmed: boolean }
  | { kind: 'caught-up'; hadNew: boolean }
  | { kind: 'end' };

export default function Feed() {
  const me = useUserId();
  const c = useColors();
  const qc = useQueryClient();

  // The "last seen" point is read once per visit, so the line stays put while you scroll.
  const [lastSeen, setLastSeenState] = useState<string | null | undefined>(undefined);
  const loadLastSeen = () => getLastSeen(me).then((v) => setLastSeenState(v ?? '1970-01-01T00:00:00Z'));
  useEffect(() => {
    loadLastSeen();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me]);

  const friends = useQuery({ queryKey: ['friends', me], queryFn: () => fetchFriends(me) });

  const feed = useInfiniteQuery({
    queryKey: ['posts', 'feed', me],
    enabled: lastSeen !== undefined,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => fetchFeedPage(pageParam),
    getNextPageParam: (last) => {
      if (last.length < PAGE_SIZE) return undefined;
      const oldest = last[last.length - 1];
      // Stop once we reach posts you've already seen: the feed ends there.
      if (lastSeen && oldest.created_at <= lastSeen) return undefined;
      return oldest.created_at;
    },
  });

  const posts = useMemo(() => feed.data?.pages.flat() ?? [], [feed.data]);
  const newest = posts[0]?.created_at;

  // Remember the newest post we showed, for next time.
  const marked = useRef<string | null>(null);
  useEffect(() => {
    if (newest && lastSeen && newest > lastSeen && marked.current !== newest) {
      marked.current = newest;
      setLastSeen(me, newest).catch(() => {});
    }
  }, [newest, lastSeen, me]);

  const items: Item[] = useMemo(() => {
    if (!lastSeen) return [];
    const fresh = posts.filter((p) => p.created_at > lastSeen);
    const seen = posts.filter((p) => p.created_at <= lastSeen).slice(0, SEEN_TAIL);
    const out: Item[] = fresh.map((p) => ({ kind: 'post', post: p, dimmed: false }));
    if (!feed.hasNextPage) {
      out.push({ kind: 'caught-up', hadNew: fresh.length > 0 });
      out.push(...seen.map((p) => ({ kind: 'post' as const, post: p, dimmed: true })));
      if (seen.length) out.push({ kind: 'end' });
    }
    return out;
  }, [posts, lastSeen, feed.hasNextPage]);

  const refresh = async () => {
    await loadLastSeen();
    await qc.invalidateQueries({ queryKey: ['posts'] });
  };

  const noFriends = friends.data && friends.data.length === 0;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }} edges={['top']}>
      <FlatList
        data={items}
        keyExtractor={(it, i) => (it.kind === 'post' ? it.post.id : `${it.kind}-${i}`)}
        contentContainerStyle={{ padding: space.lg, gap: space.lg, width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center' }}
        refreshControl={<RefreshControl refreshing={feed.isRefetching} onRefresh={refresh} />}
        onEndReached={() => feed.hasNextPage && !feed.isFetchingNextPage && feed.fetchNextPage()}
        onEndReachedThreshold={0.5}
        ListHeaderComponent={
          <View style={{ gap: space.lg }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T variant="title">Friends’ news</T>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="New post"
                onPress={() => router.push('/compose')}
                style={{ backgroundColor: c.accent, borderRadius: 999, padding: space.sm }}>
                <PlusIcon color={c.accentText} />
              </Pressable>
            </Row>
            {noFriends ? (
              <Card>
                <T variant="heading">Bring your people here</T>
                <T muted>
                  openmedia only shows posts from friends. Send an invite link to a few people you’d
                  like to keep up with.
                </T>
                <Button title="Invite friends" onPress={() => router.push('/friends')} />
              </Card>
            ) : null}
            <ErrorText error={feed.error} />
          </View>
        }
        ListEmptyComponent={feed.isLoading || lastSeen === undefined ? <Loading /> : undefined}
        ListFooterComponent={feed.isFetchingNextPage ? <Loading /> : undefined}
        renderItem={({ item }) => {
          if (item.kind === 'post') return <PostCard post={item.post} me={me} dimmed={item.dimmed} />;
          if (item.kind === 'caught-up') return <CaughtUp hadNew={item.hadNew} />;
          return (
            <T variant="small" muted style={{ textAlign: 'center', paddingVertical: space.lg }}>
              That’s everything for now. Older posts live on each friend’s profile.
            </T>
          );
        }}
      />
    </SafeAreaView>
  );
}

function CaughtUp({ hadNew }: { hadNew: boolean }) {
  const c = useColors();
  return (
    <View style={{ alignItems: 'center', paddingVertical: space.xl, gap: space.sm }}>
      <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center' }}>
        <T style={{ fontSize: 22, color: c.accent }}>✓</T>
      </View>
      <T variant="heading">You’re all caught up</T>
      <T muted style={{ textAlign: 'center' }}>
        {hadNew ? 'That’s all your friends have shared since last time.' : 'Nothing new from your friends since last time.'}
      </T>
    </View>
  );
}
