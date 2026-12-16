import { router } from 'expo-router';
import { View } from 'react-native';

import { Avatar, Button, Card, Row, Screen, T } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { space } from '@/lib/theme';

export default function Me() {
  const { profile, session, signOut } = useAuth();
  if (!profile) return null;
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
        <T variant="heading">The openmedia promise</T>
        <T variant="small" muted>
          No ads. No algorithm. No reels. No strangers. Your feed ends when you’ve seen what your friends
          shared. Data export and account deletion are coming in the pilot release.
        </T>
      </Card>
    </Screen>
  );
}
