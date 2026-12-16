import { useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { Button, ErrorText, Input, Row, Screen, T } from '@/components/ui';
import { addPostMedia, createPost } from '@/lib/api';
import { useUserId } from '@/lib/auth';
import { prepareImage, uploadPostImage } from '@/lib/media';
import { radius, space, useColors } from '@/lib/theme';

const MAX_PHOTOS = 10;
type Picked = { uri: string; width: number; height: number };

export default function Compose() {
  const me = useUserId();
  const c = useColors();
  const qc = useQueryClient();
  const [body, setBody] = useState('');
  const [photos, setPhotos] = useState<Picked[]>([]);
  const [audience, setAudience] = useState<'friends' | 'close'>('friends');
  const [location, setLocation] = useState('');
  const [showLocation, setShowLocation] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  async function pick() {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: MAX_PHOTOS - photos.length,
      quality: 1,
    });
    if (!res.canceled) {
      setPhotos((prev) =>
        [...prev, ...res.assets.map((a) => ({ uri: a.uri, width: a.width, height: a.height }))].slice(0, MAX_PHOTOS),
      );
    }
  }

  async function publish() {
    setBusy(true);
    setError(null);
    try {
      const postId = await createPost({
        author: me,
        body: body.trim(),
        audience,
        location_name: location.trim() || null,
      });
      const media = [];
      for (let i = 0; i < photos.length; i++) {
        setProgress(`Uploading photo ${i + 1} of ${photos.length}…`);
        const img = await prepareImage(photos[i].uri, photos[i].width, photos[i].height);
        const path = await uploadPostImage(me, postId, img.uri);
        media.push({ storage_path: path, width: img.width, height: img.height, position: i });
      }
      await addPostMedia(postId, media);
      await qc.invalidateQueries({ queryKey: ['posts'] });
      router.back();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  const canPost = (body.trim().length > 0 || photos.length > 0) && !busy;

  return (
    <Screen edges={['bottom']}>
      <TextInput
        multiline
        autoFocus
        placeholder="What’s new with you?"
        placeholderTextColor={c.muted}
        value={body}
        onChangeText={setBody}
        maxLength={5000}
        style={{ minHeight: 140, fontSize: 18, lineHeight: 26, color: c.text, textAlignVertical: 'top' }}
      />

      {photos.length ? (
        <ScrollView horizontal contentContainerStyle={{ gap: space.sm }}>
          {photos.map((p, i) => (
            <View key={p.uri}>
              <Image source={{ uri: p.uri }} style={{ width: 96, height: 96, borderRadius: radius.md }} contentFit="cover" />
              <Pressable
                accessibilityLabel="Remove photo"
                onPress={() => setPhotos(photos.filter((_, j) => j !== i))}
                style={{ position: 'absolute', top: 4, right: 4, backgroundColor: '#000a', borderRadius: 12, width: 24, height: 24, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: '#fff', fontSize: 14 }}>✕</Text>
              </Pressable>
            </View>
          ))}
        </ScrollView>
      ) : null}

      <Row style={{ flexWrap: 'wrap' }}>
        <Button
          kind="secondary"
          title={photos.length ? `Photos ${photos.length}/${MAX_PHOTOS}` : 'Add photos'}
          onPress={pick}
          disabled={photos.length >= MAX_PHOTOS}
        />
        <Button kind="secondary" title={showLocation ? 'Hide place' : 'Add place'} onPress={() => setShowLocation(!showLocation)} />
      </Row>
      {showLocation ? (
        <Input placeholder="Where are you? (e.g. Helsinki)" value={location} onChangeText={setLocation} maxLength={120} />
      ) : null}

      <View style={{ gap: space.sm }}>
        <T variant="label" muted>Who can see this</T>
        <Row>
          <Choice label="All friends" active={audience === 'friends'} onPress={() => setAudience('friends')} />
          <Choice label="Close friends" active={audience === 'close'} onPress={() => setAudience('close')} />
        </Row>
        {audience === 'close' ? (
          <T variant="small" muted>Choose your close friends from the Friends tab.</T>
        ) : null}
      </View>

      <ErrorText error={error} />
      {progress ? <T variant="small" muted>{progress}</T> : null}
      <Button title="Share with friends" onPress={publish} loading={busy} disabled={!canPost} />
    </Screen>
  );
}

function Choice({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected: active }}
      style={{
        paddingVertical: space.sm,
        paddingHorizontal: space.lg,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: active ? c.accent : c.border,
        backgroundColor: active ? c.soft : 'transparent',
      }}>
      <Text style={{ color: active ? c.accent : c.text, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}
