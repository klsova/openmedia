import { Platform, Share } from 'react-native';

import { supabase } from './supabase';

async function listAll(bucket: 'avatars' | 'post-media', prefix: string): Promise<string[]> {
  const out: string[] = [];
  const { data } = await supabase.storage.from(bucket).list(prefix, { limit: 1000 });
  for (const item of data ?? []) {
    const path = prefix ? `${prefix}/${item.name}` : item.name;
    // Folders come back without an id.
    if (item.id) out.push(path);
    else out.push(...(await listAll(bucket, path)));
  }
  return out;
}

/** Everything you created, as one JSON document. Photo links are valid for 7 days. */
export async function buildExport(userId: string) {
  const [profile, posts, comments, hearts, friendships, close] = await Promise.all([
    supabase.from('profiles').select('*').eq('id', userId).single(),
    supabase.from('posts').select('*, post_media(*)').eq('author', userId).order('created_at'),
    supabase.from('comments').select('*').eq('author', userId).order('created_at'),
    supabase.from('reactions').select('*').eq('user_id', userId),
    supabase.from('friendships').select('*'),
    supabase.from('close_friends').select('friend').eq('owner', userId),
  ]);
  const paths = (posts.data ?? []).flatMap((p: { post_media: { storage_path: string }[] }) =>
    p.post_media.map((m) => m.storage_path),
  );
  const links: Record<string, string> = {};
  if (paths.length) {
    const { data } = await supabase.storage.from('post-media').createSignedUrls(paths, 7 * 24 * 3600);
    for (const d of data ?? []) if (d.path && d.signedUrl) links[d.path] = d.signedUrl;
  }
  return {
    exported_at: new Date().toISOString(),
    profile: profile.data,
    posts: (posts.data ?? []).map((p: { post_media: { storage_path: string }[] }) => ({
      ...p,
      post_media: p.post_media.map((m) => ({ ...m, download_url: links[m.storage_path] ?? null })),
    })),
    comments: comments.data,
    hearts: hearts.data,
    friends: (friendships.data ?? []).map((f: { user_a: string; user_b: string; created_at: string }) => ({
      friend_id: f.user_a === userId ? f.user_b : f.user_a,
      since: f.created_at,
    })),
    close_friends: (close.data ?? []).map((c: { friend: string }) => c.friend),
  };
}

export async function downloadExport(userId: string) {
  const json = JSON.stringify(await buildExport(userId), null, 2);
  if (Platform.OS === 'web') {
    const blob = new Blob([json], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `openmedia-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  } else {
    await Share.share({ message: json, title: 'openmedia export' });
  }
}

/** Removes your files, then your account. Everything else is deleted by the database. */
export async function deleteAccount(userId: string) {
  for (const bucket of ['post-media', 'avatars'] as const) {
    const files = await listAll(bucket, userId);
    for (let i = 0; i < files.length; i += 100) {
      await supabase.storage.from(bucket).remove(files.slice(i, i + 100));
    }
  }
  const { error } = await supabase.rpc('delete_my_account');
  if (error) throw new Error(error.message);
  await supabase.auth.signOut();
}
