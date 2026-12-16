import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { Link, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';

import { deletePost, reactionCount, reportPost, toggleHeart } from '@/lib/api';
import { signedUrls } from '@/lib/media';
import { MAX_WIDTH, radius, space, useColors } from '@/lib/theme';
import { timeAgo } from '@/lib/time';
import type { Post } from '@/lib/types';

import { Avatar, Button, Card, Input, Row, T } from './ui';

export function PostCard({
  post,
  me,
  dimmed,
  showCommentsLink = true,
}: {
  post: Post;
  me: string;
  dimmed?: boolean;
  showCommentsLink?: boolean;
}) {
  const c = useColors();
  const qc = useQueryClient();
  const [menu, setMenu] = useState<null | 'open' | 'report' | 'confirm-delete'>(null);
  const [reason, setReason] = useState('');
  const mine = post.author === me;

  const hearted = post.reactions.some((r) => r.user_id === me);
  const [optimistic, setOptimistic] = useState<boolean | null>(null);
  const isHearted = optimistic ?? hearted;
  useEffect(() => setOptimistic(null), [hearted]);

  const heart = useMutation({
    mutationFn: () => toggleHeart(post.id, me, isHearted),
    onMutate: () => setOptimistic(!isHearted),
    onError: () => setOptimistic(null),
    onSettled: () => qc.invalidateQueries({ queryKey: ['posts'] }),
  });

  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    // Only the author ever gets a number back.
    if (mine) reactionCount(post.id).then(setCount).catch(() => {});
  }, [mine, post.id, post.reactions.length]);

  const remove = useMutation({
    mutationFn: () => deletePost(post.id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['posts'] }),
  });
  const report = useMutation({
    mutationFn: () => reportPost(me, post.id, reason.trim() || 'No reason given'),
    onSuccess: () => setMenu(null),
  });

  const likers = post.reactions
    .filter((r) => r.user_id !== me)
    .map((r) => r.profiles?.display_name)
    .filter(Boolean) as string[];
  const commentCount = post.comments?.[0]?.count ?? 0;

  return (
    <Card style={{ opacity: dimmed ? 0.75 : 1 }}>
      <Row>
        <Link href={`/profile/${post.author_profile.username}`} asChild>
          <Pressable>
            <Avatar name={post.author_profile.display_name} path={post.author_profile.avatar_path} />
          </Pressable>
        </Link>
        <View style={{ flex: 1 }}>
          <Link href={`/profile/${post.author_profile.username}`}>
            <T style={{ fontWeight: '600' }}>{post.author_profile.display_name}</T>
          </Link>
          <T variant="small" muted>
            {timeAgo(post.created_at)}
            {post.edited_at ? ' · edited' : ''}
            {post.audience === 'close' ? ' · close friends' : ''}
            {post.location_name ? ` · ${post.location_name}` : ''}
          </T>
        </View>
        <Pressable
          accessibilityLabel="Post options"
          hitSlop={12}
          onPress={() => setMenu(menu ? null : 'open')}>
          <Text style={{ color: c.muted, fontSize: 20, paddingHorizontal: space.xs }}>···</Text>
        </Pressable>
      </Row>

      {menu === 'open' ? (
        <Row style={{ flexWrap: 'wrap' }}>
          {mine ? (
            <Button kind="danger" title="Delete post" onPress={() => setMenu('confirm-delete')} />
          ) : (
            <Button kind="ghost" title="Report" onPress={() => setMenu('report')} />
          )}
          <Button kind="ghost" title="Cancel" onPress={() => setMenu(null)} />
        </Row>
      ) : null}
      {menu === 'confirm-delete' ? (
        <Row>
          <T variant="small" style={{ flex: 1 }}>Delete this post for everyone?</T>
          <Button kind="danger" title="Delete" loading={remove.isPending} onPress={() => remove.mutate()} />
          <Button kind="ghost" title="Keep" onPress={() => setMenu(null)} />
        </Row>
      ) : null}
      {menu === 'report' ? (
        <View style={{ gap: space.sm }}>
          <Input placeholder="What's wrong with this post?" value={reason} onChangeText={setReason} />
          <Row>
            <Button title="Send report" loading={report.isPending} onPress={() => report.mutate()} />
            <Button kind="ghost" title="Cancel" onPress={() => setMenu(null)} />
          </Row>
        </View>
      ) : null}

      {post.body ? <T>{post.body}</T> : null}
      {post.post_media.length ? <Photos paths={post.post_media.map((m) => m.storage_path)} /> : null}

      <Row style={{ justifyContent: 'space-between' }}>
        <Row style={{ gap: space.sm }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={isHearted ? 'Remove heart' : 'Send a heart'}
            onPress={() => heart.mutate()}
            hitSlop={8}>
            <Text style={{ fontSize: 22, color: isHearted ? c.heart : c.muted }}>
              {isHearted ? '♥' : '♡'}
            </Text>
          </Pressable>
          <T variant="small" muted numberOfLines={1} style={{ flexShrink: 1 }}>
            {mine && count != null
              ? count === 0
                ? 'No hearts yet'
                : `${count} ${count === 1 ? 'heart' : 'hearts'} (only you see this)`
              : likers.length
                ? `${likers.slice(0, 3).join(', ')}${likers.length > 3 ? ' and others' : ''}`
                : ''}
          </T>
        </Row>
        {showCommentsLink ? (
          <Pressable onPress={() => router.push(`/post/${post.id}`)} hitSlop={8}>
            <T variant="small" style={{ color: c.accent, fontWeight: '600' }}>
              {commentCount === 0 ? 'Comment' : `${commentCount} comment${commentCount === 1 ? '' : 's'}`}
            </T>
          </Pressable>
        ) : null}
      </Row>
    </Card>
  );
}

function Photos({ paths }: { paths: string[] }) {
  const c = useColors();
  const { width } = useWindowDimensions();
  const [urls, setUrls] = useState<Record<string, string>>({});
  const key = paths.join('|');
  useEffect(() => {
    let live = true;
    signedUrls('post-media', paths).then((m) => live && setUrls(m));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const full = Math.min(width, MAX_WIDTH) - space.lg * 4;
  if (paths.length === 1) {
    const u = urls[paths[0]];
    return (
      <View style={{ borderRadius: radius.md, overflow: 'hidden', backgroundColor: c.soft }}>
        {u ? (
          <Image source={{ uri: u }} style={{ width: '100%', aspectRatio: 4 / 3 }} contentFit="cover" />
        ) : (
          <View style={{ width: '100%', aspectRatio: 4 / 3 }} />
        )}
      </View>
    );
  }
  const size = full * 0.8;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
      {paths.map((p) => (
        <View key={p} style={{ width: size, height: size * 0.75, borderRadius: radius.md, overflow: 'hidden', backgroundColor: c.soft }}>
          {urls[p] ? (
            <Image source={{ uri: urls[p] }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
          ) : null}
        </View>
      ))}
    </ScrollView>
  );
}
