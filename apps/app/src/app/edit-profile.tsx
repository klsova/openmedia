import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useState } from 'react';

import { Avatar, Button, ErrorText, Input, Row, Screen } from '@/components/ui';
import { useAuth, useUserId } from '@/lib/auth';
import { prepareImage, uploadAvatar } from '@/lib/media';
import { supabase } from '@/lib/supabase';

export default function EditProfile() {
  const me = useUserId();
  const { profile, refreshProfile } = useAuth();
  const [displayName, setDisplayName] = useState(profile?.display_name ?? '');
  const [bio, setBio] = useState(profile?.bio ?? '');
  const [city, setCity] = useState(profile?.city ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function changePhoto() {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    if (res.canceled) return;
    setBusy(true);
    try {
      const a = res.assets[0];
      const img = await prepareImage(a.uri, a.width, a.height);
      const path = await uploadAvatar(me, img.uri);
      const { error } = await supabase.from('profiles').update({ avatar_path: path }).eq('id', me);
      if (error) throw error;
      await refreshProfile();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    setBusy(true);
    setError(null);
    const { error } = await supabase
      .from('profiles')
      .update({ display_name: displayName.trim(), bio: bio.trim() || null, city: city.trim() || null })
      .eq('id', me);
    setBusy(false);
    if (error) return setError(error);
    await refreshProfile();
    router.back();
  }

  return (
    <Screen edges={['bottom']}>
      <Row>
        <Avatar name={displayName || '?'} path={profile?.avatar_path} size={64} />
        <Button kind="ghost" title="Change photo" onPress={changePhoto} />
      </Row>
      <Input label="Name" value={displayName} onChangeText={setDisplayName} />
      <Input label="About you" value={bio} onChangeText={setBio} multiline maxLength={280} />
      <Input label="City" value={city} onChangeText={setCity} />
      <ErrorText error={error} />
      <Button title="Save" onPress={save} loading={busy} disabled={!displayName.trim()} />
    </Screen>
  );
}
