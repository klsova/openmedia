import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Avatar, Button, Card, ErrorText, Input, Row, Screen, T } from '@/components/ui';
import { useAuth, useUserId } from '@/lib/auth';
import { prepareImage, uploadAvatar } from '@/lib/media';
import { pendingInvite } from '@/lib/pending-invite';
import { supabase } from '@/lib/supabase';
import { space } from '@/lib/theme';

const USERNAME = /^[a-z0-9_]{3,24}$/;

export default function Onboarding() {
  const userId = useUserId();
  const { refreshProfile, signOut } = useAuth();
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [city, setCity] = useState('');
  const [birthYear, setBirthYear] = useState('');
  const [avatar, setAvatar] = useState<{ uri: string; width: number; height: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const year = Number(birthYear);
  const thisYear = new Date().getFullYear();
  const tooYoung = birthYear.length === 4 && thisYear - year < 13;
  const valid =
    displayName.trim().length > 0 && USERNAME.test(username) && birthYear.length === 4 && !tooYoung;

  async function pick() {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    if (!res.canceled) {
      const a = res.assets[0];
      setAvatar({ uri: a.uri, width: a.width, height: a.height });
    }
  }

  async function save() {
    setBusy(true);
    setError(null);
    try {
      let avatar_path: string | null = null;
      if (avatar) {
        const img = await prepareImage(avatar.uri, avatar.width, avatar.height);
        avatar_path = await uploadAvatar(userId, img.uri);
      }
      const { error } = await supabase.from('profiles').insert({
        id: userId,
        username,
        display_name: displayName.trim(),
        city: city.trim() || null,
        birth_year: year,
        avatar_path,
      });
      if (error) {
        throw new Error(error.code === '23505' ? 'That username is taken.' : error.message);
      }
      await refreshProfile();
      const code = await pendingInvite.get();
      if (code) router.replace(`/invite/${code}`);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen edges={['top', 'bottom']}>
      <View style={{ marginTop: space.xxl, gap: space.sm }}>
        <T variant="title">Welcome</T>
        <T muted>Only people you add as friends will see this.</T>
      </View>
      <Card>
        <Row>
          <Pressable onPress={pick} accessibilityLabel="Choose profile photo">
            <Avatar name={displayName || '?'} path={null} size={64} />
          </Pressable>
          <Button kind="ghost" title={avatar ? 'Photo chosen ✓' : 'Add a photo'} onPress={pick} />
        </Row>
        <Input label="Your name" value={displayName} onChangeText={setDisplayName} autoComplete="name" />
        <Input
          label="Username"
          value={username}
          onChangeText={(t) => setUsername(t.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
          autoCapitalize="none"
          placeholder="3 to 24 letters, numbers or _"
        />
        <Input label="City (optional)" value={city} onChangeText={setCity} />
        <Input
          label="Birth year"
          value={birthYear}
          onChangeText={(t) => setBirthYear(t.replace(/\D/g, '').slice(0, 4))}
          keyboardType="number-pad"
          placeholder="Used only to check you are 13 or older"
        />
        {tooYoung ? <T variant="small">You need to be at least 13 to use openmedia.</T> : null}
        <ErrorText error={error} />
        <Button title="Continue" onPress={save} loading={busy} disabled={!valid} />
        <Button kind="ghost" title="Sign out" onPress={signOut} />
      </Card>
    </Screen>
  );
}
