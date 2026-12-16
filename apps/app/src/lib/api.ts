import { supabase } from './supabase';
import type { Comment, FriendRequest, NotificationRow, Post, ProfileLite } from './types';

const PROFILE_LITE = 'id, username, display_name, avatar_path';
const POST_SELECT = `*, author_profile:profiles!posts_author_fkey(${PROFILE_LITE}), post_media(*), reactions(user_id, profiles(display_name)), comments(count)`;

export const PAGE_SIZE = 20;

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}

function sortMedia(posts: Post[]) {
  for (const p of posts) p.post_media.sort((a, b) => a.position - b.position);
  return posts;
}

/** Friends' posts, newest first. No ranking, ever. */
export async function fetchFeedPage(before: string | null): Promise<Post[]> {
  const res = await supabase
    .rpc('get_feed', { before: before ?? undefined, page_size: PAGE_SIZE })
    .select(POST_SELECT);
  return sortMedia(check(res) as unknown as Post[]);
}

export async function fetchUserPosts(userId: string, before: string | null): Promise<Post[]> {
  let q = supabase
    .from('posts')
    .select(POST_SELECT)
    .eq('author', userId)
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
    .limit(PAGE_SIZE);
  if (before) q = q.lt('created_at', before);
  return sortMedia(check(await q) as unknown as Post[]);
}

export async function fetchPost(id: string): Promise<Post | null> {
  const res = await supabase.from('posts').select(POST_SELECT).eq('id', id).maybeSingle();
  const post = check(res) as unknown as Post | null;
  return post ? sortMedia([post])[0] : null;
}

export async function getLastSeen(userId: string): Promise<string | null> {
  const res = await supabase
    .from('feed_state')
    .select('last_seen_post_at')
    .eq('user_id', userId)
    .maybeSingle();
  return (check(res) as { last_seen_post_at: string } | null)?.last_seen_post_at ?? null;
}

export async function setLastSeen(userId: string, at: string) {
  check(
    await supabase.from('feed_state').upsert({ user_id: userId, last_seen_post_at: at }),
  );
}

export async function createPost(input: {
  author: string;
  body: string;
  audience: 'friends' | 'close';
  location_name?: string | null;
}) {
  const res = await supabase.from('posts').insert(input).select('id').single();
  return (check(res) as { id: string }).id;
}

export async function addPostMedia(
  postId: string,
  items: { storage_path: string; width: number; height: number; position: number }[],
) {
  if (!items.length) return;
  check(await supabase.from('post_media').insert(items.map((m) => ({ ...m, post_id: postId }))));
}

export async function deletePost(postId: string) {
  check(
    await supabase.from('posts').update({ deleted_at: new Date().toISOString() }).eq('id', postId),
  );
}

export async function toggleHeart(postId: string, userId: string, hearted: boolean) {
  if (hearted) {
    check(await supabase.from('reactions').delete().eq('post_id', postId).eq('user_id', userId));
  } else {
    check(await supabase.from('reactions').insert({ post_id: postId, user_id: userId }));
  }
}

export async function reactionCount(postId: string): Promise<number | null> {
  return check(await supabase.rpc('reaction_count', { p: postId })) as number | null;
}

export async function fetchComments(postId: string): Promise<Comment[]> {
  const res = await supabase
    .from('comments')
    .select(`*, author_profile:profiles!comments_author_fkey(${PROFILE_LITE})`)
    .eq('post_id', postId)
    .is('deleted_at', null)
    .order('created_at', { ascending: true });
  return check(res) as unknown as Comment[];
}

export async function addComment(postId: string, author: string, body: string, parentId?: string) {
  check(
    await supabase
      .from('comments')
      .insert({ post_id: postId, author, body, parent_id: parentId ?? null }),
  );
}

export async function deleteComment(id: string) {
  check(
    await supabase.from('comments').update({ deleted_at: new Date().toISOString() }).eq('id', id),
  );
}

// ---- Friends ---------------------------------------------------------------

export async function fetchFriends(userId: string): Promise<ProfileLite[]> {
  const res = await supabase
    .from('friendships')
    .select(`user_a, user_b, a:profiles!friendships_user_a_fkey(${PROFILE_LITE}), b:profiles!friendships_user_b_fkey(${PROFILE_LITE})`);
  const rows = check(res) as unknown as {
    user_a: string;
    a: ProfileLite;
    b: ProfileLite;
  }[];
  return rows
    .map((r) => (r.user_a === userId ? r.b : r.a))
    .sort((x, y) => x.display_name.localeCompare(y.display_name));
}

export async function fetchPendingRequests(): Promise<
  (FriendRequest & { from_profile: ProfileLite | null })[]
> {
  // The sender is not a friend yet, so their profile row is hidden by RLS;
  // we resolve it through the exact-lookup RPC by id instead.
  const res = await supabase
    .from('friend_requests')
    .select('*')
    .eq('status', 'pending')
    .order('created_at', { ascending: false });
  const rows = check(res) as FriendRequest[];
  const out = [];
  for (const r of rows) {
    const p = await supabase.rpc('profile_for_request', { request_id: r.id }).maybeSingle();
    out.push({ ...r, from_profile: (p.data as ProfileLite | null) ?? null });
  }
  return out;
}

export async function findUser(username: string): Promise<ProfileLite | null> {
  const res = await supabase
    .rpc('find_user_by_username', { uname: username.trim().toLowerCase() })
    .maybeSingle();
  return (check(res) as ProfileLite | null) ?? null;
}

export async function sendFriendRequest(target: string) {
  check(await supabase.rpc('send_friend_request', { target }));
}

export async function respondFriendRequest(requestId: string, accept: boolean) {
  check(await supabase.rpc('respond_friend_request', { request_id: requestId, accept }));
}

export async function cancelFriendRequest(requestId: string) {
  check(await supabase.from('friend_requests').delete().eq('id', requestId));
}

export async function createInvite(userId: string): Promise<string> {
  const res = await supabase
    .from('invites')
    .insert({ created_by: userId })
    .select('code')
    .single();
  return (check(res) as { code: string }).code;
}

export async function latestInvite(userId: string): Promise<string | null> {
  const res = await supabase
    .from('invites')
    .select('code, expires_at, uses, max_uses')
    .eq('created_by', userId)
    .gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  const row = check(res) as { code: string; uses: number; max_uses: number } | null;
  return row && row.uses < row.max_uses ? row.code : null;
}

export async function acceptInvite(code: string): Promise<string> {
  return check(await supabase.rpc('accept_invite', { invite_code: code })) as string;
}

export async function invitePreview(code: string): Promise<ProfileLite | null> {
  const res = await supabase.rpc('invite_preview', { invite_code: code }).maybeSingle();
  return (res.data as ProfileLite | null) ?? null;
}

export async function unfriend(target: string) {
  check(await supabase.rpc('unfriend', { target }));
}

export async function blockUser(target: string) {
  check(await supabase.rpc('block_user', { target }));
}

export async function setMuted(userId: string, target: string, muted: boolean) {
  if (muted) {
    check(await supabase.from('mutes').upsert({ user_id: userId, target }));
  } else {
    check(await supabase.from('mutes').delete().eq('user_id', userId).eq('target', target));
  }
}

export async function isMuted(userId: string, target: string) {
  const res = await supabase
    .from('mutes')
    .select('target')
    .eq('user_id', userId)
    .eq('target', target)
    .maybeSingle();
  return !!check(res);
}

export async function fetchCloseFriends(userId: string): Promise<Set<string>> {
  const res = await supabase.from('close_friends').select('friend').eq('owner', userId);
  return new Set((check(res) as { friend: string }[]).map((r) => r.friend));
}

export async function setCloseFriend(userId: string, friend: string, close: boolean) {
  if (close) check(await supabase.from('close_friends').upsert({ owner: userId, friend }));
  else
    check(await supabase.from('close_friends').delete().eq('owner', userId).eq('friend', friend));
}

export async function fetchProfileByUsername(username: string) {
  const res = await supabase.from('profiles').select('*').eq('username', username).maybeSingle();
  return check(res);
}

// ---- Notifications ---------------------------------------------------------

export async function fetchNotifications(): Promise<NotificationRow[]> {
  const res = await supabase.rpc('get_notifications', { max_rows: 50 });
  return check(res) as unknown as NotificationRow[];
}

export async function markNotificationsRead() {
  check(
    await supabase
      .from('notifications')
      .update({ read_at: new Date().toISOString() })
      .is('read_at', null),
  );
}

export async function unreadCount(): Promise<number> {
  const res = await supabase
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .is('read_at', null);
  if (res.error) throw new Error(res.error.message);
  return res.count ?? 0;
}

// ---- Reports ---------------------------------------------------------------

export async function reportPost(reporter: string, postId: string, reason: string) {
  check(await supabase.from('reports').insert({ reporter, post_id: postId, reason }));
}
