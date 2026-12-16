import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { PostCard } from '@/components/post-card';
import { Avatar, Button, ErrorText, Input, Loading, Row, Screen, T } from '@/components/ui';
import { addComment, deleteComment, fetchComments, fetchPost } from '@/lib/api';
import { useUserId } from '@/lib/auth';
import { space, useColors } from '@/lib/theme';
import { timeAgo } from '@/lib/time';
import type { Comment } from '@/lib/types';

export default function PostScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useUserId();
  const c = useColors();
  const qc = useQueryClient();
  const post = useQuery({ queryKey: ['posts', 'one', id], queryFn: () => fetchPost(id) });
  const comments = useQuery({ queryKey: ['posts', 'comments', id], queryFn: () => fetchComments(id) });
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<Comment | null>(null);

  const send = useMutation({
    mutationFn: () => addComment(id, me, text.trim(), replyTo?.id),
    onSuccess: () => {
      setText('');
      setReplyTo(null);
      qc.invalidateQueries({ queryKey: ['posts'] });
    },
  });
  const remove = useMutation({
    mutationFn: (commentId: string) => deleteComment(commentId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['posts'] }),
  });

  if (post.isLoading) return <Loading />;
  if (!post.data)
    return (
      <Screen>
        <T muted>This post was deleted or isn’t shared with you.</T>
      </Screen>
    );

  const all = comments.data ?? [];
  const top = all.filter((x) => !x.parent_id);
  const replies = (pid: string) => all.filter((x) => x.parent_id === pid);
  const canDelete = (x: Comment) => x.author === me || post.data!.author === me;

  const renderComment = (x: Comment, nested: boolean) => (
    <View key={x.id} style={{ gap: space.xs, marginLeft: nested ? 48 : 0 }}>
      <Row style={{ alignItems: 'flex-start' }}>
        <Avatar name={x.author_profile.display_name} path={x.author_profile.avatar_path} size={32} />
        <View style={{ flex: 1, gap: 2 }}>
          <T variant="small">
            <T variant="small" style={{ fontWeight: '600' }}>{x.author_profile.display_name}</T>
            {'  '}
            <T variant="small" muted>{timeAgo(x.created_at)}</T>
          </T>
          <T>{x.body}</T>
          <Row style={{ gap: space.lg }}>
            {!nested ? (
              <Pressable onPress={() => setReplyTo(x)}>
                <T variant="small" style={{ color: c.accent, fontWeight: '600' }}>Reply</T>
              </Pressable>
            ) : null}
            {canDelete(x) ? (
              <Pressable onPress={() => remove.mutate(x.id)}>
                <T variant="small" muted>Delete</T>
              </Pressable>
            ) : null}
          </Row>
        </View>
      </Row>
    </View>
  );

  return (
    <Screen edges={['bottom']}>
      <PostCard post={post.data} me={me} showCommentsLink={false} />
      <View style={{ gap: space.lg }}>
        {top.map((x) => (
          <View key={x.id} style={{ gap: space.md }}>
            {renderComment(x, false)}
            {replies(x.id).map((r) => renderComment(r, true))}
          </View>
        ))}
        {comments.isSuccess && top.length === 0 ? <T muted>No comments yet.</T> : null}
      </View>
      <View style={{ gap: space.sm }}>
        {replyTo ? (
          <Row>
            <T variant="small" muted style={{ flex: 1 }}>
              Replying to {replyTo.author_profile.display_name}
            </T>
            <Button kind="ghost" title="Cancel" onPress={() => setReplyTo(null)} />
          </Row>
        ) : null}
        <Input
          placeholder="Write a comment"
          value={text}
          onChangeText={setText}
          multiline
          maxLength={2000}
        />
        <ErrorText error={send.error} />
        <Button title="Send" onPress={() => send.mutate()} loading={send.isPending} disabled={!text.trim()} />
      </View>
    </Screen>
  );
}
