import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Avatar, Button, Card, ErrorText, Input, Row, Screen, T } from '@/components/ui';
import { deleteAccount, downloadExport } from '@/lib/account';
import { setPushEnabled } from '@/lib/push';
import { useAuth } from '@/lib/auth';
import { space } from '@/lib/theme';

export default function Me() {
  const { profile, session, signOut, refreshProfile } = useAuth();
  const [busy, setBusy] = useState<null | 'export' | 'delete'>(null);
  const [error, setError] = useState<unknown>(null);
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState('');
  if (!profile) return null;

  const run = async (kind: 'export' | 'delete', fn: () => Promise<void>) => {
    setBusy(kind);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(null);
    }
  };
  return (
    <Screen>
      <Row style={{ marginTop: space.lg }}>
        <Avatar name={profile.display_name} path={profile.avatar_path} size={72} />
        <View style={{ flex: 1 }}>
          <T variant="title">{profile.display_name}</T>
          <T muted>@{profile.username}{profile.city ? ` · ${profile.city}` : ''}</T>
        </View>
      </Row>
      {profile.bio ? <T>{profile.bio}</T> : null}
      <Row style={{ flexWrap: 'wrap' }}>
        <Button title="Your posts" onPress={() => router.push(`/profile/${profile.username}`)} />
        <Button kind="secondary" title="Edit profile" onPress={() => router.push('/edit-profile')} />
      </Row>

      <Card>
        <T variant="heading">Account</T>
        <T variant="small" muted>Signed in as {session?.user.email}</T>
        <Button kind="secondary" title="Sign out" onPress={signOut} />
      </Card>

      <Card>
        <T variant="heading">Notifications</T>
        <T variant="small" muted>
          Phone notifications only for friend requests, comments, replies and hearts on your posts.
          Never for anything else.
        </T>
        <Button
          kind="secondary"
          title={profile.push_enabled ? 'Turn phone notifications off' : 'Turn phone notifications on'}
          onPress={() => run('export', async () => { await setPushEnabled(profile.id, !profile.push_enabled); await refreshProfile(); })}
        />
      </Card>

      <Card>
        <T variant="heading">Your data</T>
        <T variant="small" muted>
          Download everything you’ve shared as a file. Photo links in it work for 7 days.
        </T>
        <Button
          kind="secondary"
          title="Download my data"
          loading={busy === 'export'}
          onPress={() => run('export', () => downloadExport(profile.id))}
        />
        {!confirming ? (
          <Button kind="danger" title="Delete my account" onPress={() => setConfirming(true)} />
        ) : (
          <View style={{ gap: space.sm }}>
            <T variant="small">
              This permanently deletes your profile, posts, photos, comments and friendships. It can’t
              be undone. Type your username to confirm.
            </T>
            <Input value={typed} onChangeText={setTyped} autoCapitalize="none" placeholder={profile.username} />
            <Row>
              <Button
                kind="danger"
                title="Delete forever"
                disabled={typed !== profile.username}
                loading={busy === 'delete'}
                onPress={() => run('delete', () => deleteAccount(profile.id))}
              />
              <Button kind="ghost" title="Cancel" onPress={() => { setConfirming(false); setTyped(''); }} />
            </Row>
          </View>
        )}
        <ErrorText error={error} />
      </Card>

      <Card>
        <T variant="heading">The openmedia promise</T>
        <T variant="small" muted>
          No ads. No algorithm. No reels. No strangers. Your feed ends when you’ve seen what your friends
          shared.
        </T>
      </Card>
    </Screen>
  );
}
