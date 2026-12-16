import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { supabase } from './supabase';

const MAX_EDGE = 1600;

/** Resize to at most 1600 px and re-encode as JPEG. Re-encoding also drops EXIF (including GPS). */
export async function prepareImage(uri: string, width: number, height: number) {
  const scale = Math.min(1, MAX_EDGE / Math.max(width || MAX_EDGE, height || MAX_EDGE));
  const ctx = ImageManipulator.manipulate(uri);
  if (scale < 1) ctx.resize({ width: Math.round(width * scale) });
  const image = await ctx.renderAsync();
  const result = await image.saveAsync({ compress: 0.8, format: SaveFormat.JPEG });
  return result; // { uri, width, height }
}

async function uriToArrayBuffer(uri: string): Promise<ArrayBuffer> {
  const res = await fetch(uri);
  return await res.arrayBuffer();
}

function randomId() {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export async function uploadPostImage(userId: string, postId: string, uri: string) {
  const path = `${userId}/${postId}/${randomId()}.jpg`;
  const body = await uriToArrayBuffer(uri);
  const { error } = await supabase.storage
    .from('post-media')
    .upload(path, body, { contentType: 'image/jpeg', upsert: false });
  if (error) throw error;
  return path;
}

export async function uploadAvatar(userId: string, uri: string) {
  const path = `${userId}/${randomId()}.jpg`;
  const body = await uriToArrayBuffer(uri);
  const { error } = await supabase.storage
    .from('avatars')
    .upload(path, body, { contentType: 'image/jpeg', upsert: false });
  if (error) throw error;
  return path;
}

/** Signed URLs for private files, cached for most of their lifetime. */
const cache = new Map<string, { url: string; expires: number }>();
const TTL_SECONDS = 60 * 60;

export async function signedUrls(bucket: 'post-media' | 'avatars', paths: string[]) {
  const now = Date.now();
  const missing = paths.filter((p) => {
    const hit = cache.get(`${bucket}/${p}`);
    return !hit || hit.expires < now;
  });
  if (missing.length) {
    const { data } = await supabase.storage.from(bucket).createSignedUrls(missing, TTL_SECONDS);
    for (const item of data ?? []) {
      if (item.signedUrl && item.path) {
        cache.set(`${bucket}/${item.path}`, {
          url: item.signedUrl,
          expires: now + (TTL_SECONDS - 300) * 1000,
        });
      }
    }
  }
  const out: Record<string, string> = {};
  for (const p of paths) {
    const hit = cache.get(`${bucket}/${p}`);
    if (hit) out[p] = hit.url;
  }
  return out;
}
