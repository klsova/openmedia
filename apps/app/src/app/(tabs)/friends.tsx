import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { Link } from 'expo-router';
import { useState } from 'react';
import { Pressable, Share, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import { Avatar, Button, Card, ErrorText, Input, Row, Screen, T } from '@/components/ui';
import {
  cancelFriendRequest,
  createInvite,
  fetchCloseFriends,
  fetchFriends,
  fetchPendingRequests,
  findUser,
  latestInvite,
  respondFriendRequest,
  sendFriendRequest,
  setCloseFriend,
} from '@/lib/api';
import { useUserId } from '@/lib/auth';
import { inviteUrl } from '@/lib/links';
import { space, useColors } from '@/lib/theme';
import type { ProfileLite } from '@/lib/types';

export default function Friends() {
  const me = useUserId();
  const c = useColors();
  const qc = useQueryClient();
  const refreshAll = () => qc.invalidateQueries();

  // Invite link
  const invite = useQuery({ queryKey: ['invite', me], queryFn: () => latestInvite(me) });
  const newInvite = useMutation({
    mutationFn: () => createInvite(me),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['invite', me] }),
  });
  const [showQr, setShowQr] = useState(false);
  const [copied, setCopied] = useState(false);
  const url = invite.data ? inviteUrl(invite.data) : null;

  // Requests and friends
  const requests = useQuery({ queryKey: ['requests', me], queryFn: fetchPendingRequests });
  const friends = useQuery({ queryKey: ['friends', me], queryFn: () => fetchFriends(me) });
  const close = useQuery({ queryKey: ['close', me], queryFn: () => fetchCloseFriends(me) });
  const respond = useMutation({
    mutationFn: ({ id, accept }: { id: string; accept: boolean }) => respondFriendRequest(id, accept),
    onSuccess: refreshAll,
  });
  const cancel = useMutation({ mutationFn: cancelFriendRequest, onSuccess: refreshAll });
  const toggleClose = useMutation({
    mutationFn: ({ id, on }: { id: string; on: boolean }) => setCloseFriend(me, id, on),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['close', me] }),
  });

  // Add by username
  const [username, setUsername] = useState('');
  const [found, setFound] = useState<ProfileLite | null | undefined>(undefined);
  const search = useMutation({ mutationFn: () => findUser(username), onSuccess: setFound });
  const request = useMutation({
    mutationFn: (id: string) => sendFriendRequest(id),
    onSuccess: () => {
      setFound(undefined);
      setUsername('');
      refreshAll();
    },
  });

  const incoming = (requests.data ?? []).filter((r) => r.to_user === me);
  const outgoing = (requests.data ?? []).filter((r) => r.from_user === me);
  const friendIds = new Set((friends.data ?? []).map((f) => f.id));

  return (
    <Screen>
      <T variant="title">Friends</T>

      <Card>
        <T variant="heading">Invite a friend</T>
        <T muted>Anyone who opens your link becomes your friend. Links work 14 days, for up to 10 people.</T>
        {url ? (
          <>
            <T variant="small" selectable style={{ color: c.accent }}>{url}</T>
            <Row style={{ flexWrap: 'wrap' }}>
              <Button
                title={copied ? 'Copied' : 'Copy link'}
                onPress={async () => {
                  await Clipboard.setStringAsync(url);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                }}
              />
              <Button
                kind="secondary"
                title="Share"
                onPress={() => Share.share({ message: `Join me on openmedia: ${url}` })}
              />
              <Button kind="secondary" title={showQr ? 'Hide QR' : 'Show QR'} onPress={() => setShowQr(!showQr)} />
            </Row>
            {showQr ? (
              <View style={{ alignItems: 'center', padding: space.lg, backgroundColor: '#fff', borderRadius: 16 }}>
                <QRCode value={url} size={200} />
              </View>
            ) : null}
            <Button kind="ghost" title="Make a new link" onPress={() => newInvite.mutate()} />
          </>
        ) : (
          <Button title="Create invite link" onPress={() => newInvite.mutate()} loading={newInvite.isPending} />
        )}
        <ErrorText error={newInvite.error} />
      </Card>

      {incoming.length ? (
        <Card>
          <T variant="heading">Friend requests</T>
          {incoming.map((r) => (
            <Row key={r.id}>
              <Avatar name={r.from_profile?.display_name ?? '?'} path={null} />
              <View style={{ flex: 1 }}>
                <T style={{ fontWeight: '600' }}>{r.from_profile?.display_name ?? 'Someone'}</T>
                <T variant="small" muted>@{r.from_profile?.username}</T>
              </View>
              <Button title="Accept" onPress={() => respond.mutate({ id: r.id, accept: true })} />
              <Button kind="ghost" title="Decline" onPress={() => respond.mutate({ id: r.id, accept: false })} />
            </Row>
          ))}
          <ErrorText error={respond.error} />
        </Card>
      ) : null}

      <Card>
        <T variant="heading">Add by username</T>
        <Row>
          <View style={{ flex: 1 }}>
            <Input
              placeholder="their_username"
              autoCapitalize="none"
              value={username}
              onChangeText={(t) => {
                setUsername(t);
                setFound(undefined);
              }}
              onSubmitEditing={() => username.trim() && search.mutate()}
            />
          </View>
          <Button kind="secondary" title="Find" onPress={() => search.mutate()} disabled={!username.trim()} loading={search.isPending} />
        </Row>
        {found === null ? <T muted>No one with that exact username.</T> : null}
        {found ? (
          <Row>
            <Avatar name={found.display_name} path={null} />
            <View style={{ flex: 1 }}>
              <T style={{ fontWeight: '600' }}>{found.display_name}</T>
              <T variant="small" muted>@{found.username}</T>
            </View>
            {found.id === me ? (
              <T muted>That’s you</T>
            ) : friendIds.has(found.id) ? (
              <T muted>Already friends</T>
            ) : (
              <Button title="Send request" onPress={() => request.mutate(found.id)} loading={request.isPending} />
            )}
          </Row>
        ) : null}
        <ErrorText error={request.error ?? search.error} />
        {outgoing.length ? (
          <View style={{ gap: space.sm }}>
            <T variant="label" muted>Waiting for an answer</T>
            {outgoing.map((r) => (
              <Row key={r.id}>
                <T style={{ flex: 1 }}>{r.from_profile?.display_name ?? 'Someone'}</T>
                <Button kind="ghost" title="Cancel" onPress={() => cancel.mutate(r.id)} />
              </Row>
            ))}
          </View>
        ) : null}
      </Card>

      <Card>
        <T variant="heading">Your friends{friends.data ? ` (${friends.data.length})` : ''}</T>
        {friends.data?.length === 0 ? <T muted>No friends yet. Send someone your invite link.</T> : null}
        {(friends.data ?? []).map((f) => {
          const isClose = close.data?.has(f.id) ?? false;
          return (
            <Row key={f.id}>
              <Link href={`/profile/${f.username}`} asChild>
                <Pressable style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                  <Avatar name={f.display_name} path={f.avatar_path} />
                  <View>
                    <T style={{ fontWeight: '600' }}>{f.display_name}</T>
                    <T variant="small" muted>@{f.username}</T>
                  </View>
                </Pressable>
              </Link>
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: isClose }}
                onPress={() => toggleClose.mutate({ id: f.id, on: !isClose })}>
                <T variant="small" style={{ color: isClose ? c.accent : c.muted, fontWeight: '600' }}>
                  {isClose ? '★ Close friend' : '☆ Close friend'}
                </T>
              </Pressable>
            </Row>
          );
        })}
      </Card>
    </Screen>
  );
}
