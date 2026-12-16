// End-to-end smoke test against a real Supabase project.
// Needs "Confirm email" turned off while it runs. Creates two throwaway accounts
// (alice and bob), runs the main flows, then deletes both accounts.
// Usage: SUPABASE_URL=... SUPABASE_KEY=sb_publishable_... node scripts/e2e.mjs
import { createClient } from '../apps/app/node_modules/@supabase/supabase-js/dist/index.mjs';

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_KEY;
const run = Date.now().toString(36);
const results = [];
const check = (ok, label) => {
  results.push([ok, label]);
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}`);
};
const client = () => createClient(url, key, { auth: { persistSession: false } });
const must = (r, what) => {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
  return r.data;
};

async function makeUser(name) {
  const c = client();
  const email = `${name}.${run}@example.com`;
  must(await c.auth.signUp({ email, password: `pw-${run}-${name}!` }), `sign up ${name}`);
  const { data } = await c.auth.getSession();
  if (!data.session) throw new Error('No session after sign-up: is "Confirm email" still on?');
  const id = data.session.user.id;
  must(await c.from('profiles').insert({ id, username: `${name}_${run}`.slice(0, 24), display_name: name[0].toUpperCase() + name.slice(1), birth_year: 1990 }), `profile ${name}`);
  return { c, id, name };
}

const alice = await makeUser('alice');
const bob = await makeUser('bob');
const carol = await makeUser('carol');
try {
  // Strangers see nothing
  must(await alice.c.from('posts').insert({ author: alice.id, body: 'First post!' }), 'alice posts');
  let feed = must(await bob.c.rpc('get_feed', {}), 'bob feed');
  check(feed.length === 0, 'stranger sees no posts');
  check(must(await bob.c.from('profiles').select('id').eq('id', alice.id), 'bob reads alice').length === 0, 'stranger cannot read profile');

  // Invite link
  const inv = must(await alice.c.from('invites').insert({ created_by: alice.id }).select('code').single(), 'invite');
  check(/^[A-Za-z0-9_-]{12}$/.test(inv.code), 'invite code is URL-safe');
  const anon = client();
  const preview = must(await anon.rpc('invite_preview', { invite_code: inv.code }), 'preview');
  check(preview[0]?.display_name === 'Alice', 'signed-out invite preview shows inviter');
  must(await bob.c.rpc('accept_invite', { invite_code: inv.code }), 'bob accepts');
  feed = must(await bob.c.rpc('get_feed', {}).select('*, author_profile:profiles!posts_author_fkey(display_name), post_media(*), reactions(user_id), comments(count)'), 'bob feed embed');
  check(feed.length === 1 && feed[0].author_profile.display_name === 'Alice', 'friend sees post with author (feed + embeds)');

  // Friend request by username
  const found = must(await carol.c.rpc('find_user_by_username', { uname: `alice_${run}`.slice(0, 24) }), 'find');
  check(found.length === 1, 'exact username lookup');
  must(await carol.c.rpc('send_friend_request', { target: alice.id }), 'request');
  const reqs = must(await alice.c.from('friend_requests').select('id').eq('status', 'pending'), 'reqs');
  const who = must(await alice.c.rpc('profile_for_request', { request_id: reqs[0].id }), 'who');
  check(who[0]?.display_name === 'Carol', 'request shows requester name');
  must(await alice.c.rpc('respond_friend_request', { request_id: reqs[0].id, accept: true }), 'accept');

  // Photo upload and signed URL
  const post = must(await alice.c.from('posts').insert({ author: alice.id, body: 'With a photo' }).select('id').single(), 'photo post');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const path = `${alice.id}/${post.id}/test.png`;
  must(await alice.c.storage.from('post-media').upload(path, png, { contentType: 'image/png' }), 'upload');
  must(await alice.c.from('post_media').insert({ post_id: post.id, storage_path: path, position: 0, width: 1, height: 1 }), 'media row');
  const signed = await bob.c.storage.from('post-media').createSignedUrl(path, 60);
  check(!signed.error && !!signed.data?.signedUrl, 'friend gets signed photo URL');
  const res = signed.data ? await fetch(signed.data.signedUrl) : { ok: false };
  check(res.ok, 'signed photo URL downloads');
  const sneaky = await bob.c.storage.from('post-media').upload(`${alice.id}/${post.id}/evil.png`, png, { contentType: 'image/png' });
  check(!!sneaky.error, 'cannot upload into a friend’s folder');

  // Comments, hearts, notifications
  must(await bob.c.from('comments').insert({ post_id: post.id, author: bob.id, body: 'Nice!' }), 'comment');
  must(await bob.c.from('reactions').insert({ post_id: post.id, user_id: bob.id }), 'heart');
  check(must(await bob.c.rpc('reaction_count', { p: post.id }), 'count bob') === null, 'friend cannot see heart count');
  check(must(await alice.c.rpc('reaction_count', { p: post.id }), 'count alice') === 1, 'author sees heart count');
  const notes = must(await alice.c.rpc('get_notifications', { max_rows: 50 }), 'notes');
  check(['comment', 'reaction', 'friend_accepted'].every((t) => notes.some((n) => n.type === t)), 'author gets comment, heart and friend notifications');

  // Close friends
  must(await alice.c.from('posts').insert({ author: alice.id, body: 'Close only', audience: 'close' }), 'close post');
  feed = must(await bob.c.rpc('get_feed', {}), 'feed');
  check(!feed.some((p) => p.body === 'Close only'), 'close-friends post hidden from others');
  must(await alice.c.from('close_friends').insert({ owner: alice.id, friend: bob.id }), 'close add');
  feed = must(await bob.c.rpc('get_feed', {}), 'feed');
  check(feed.some((p) => p.body === 'Close only'), 'close friend sees it');

  // Feed state
  must(await bob.c.from('feed_state').upsert({ user_id: bob.id, last_seen_post_at: feed[0].created_at }), 'feed state');
  check(must(await bob.c.from('feed_state').select('last_seen_post_at').single(), 'fs').last_seen_post_at != null, 'last-seen point saved');

  // Mute and block
  must(await bob.c.from('mutes').insert({ user_id: bob.id, target: alice.id }), 'mute');
  check(must(await bob.c.rpc('get_feed', {}), 'feed').length === 0, 'mute hides posts');
  must(await carol.c.rpc('block_user', { target: alice.id }), 'block');
  check(must(await carol.c.rpc('get_feed', {}), 'feed').length === 0, 'block hides posts');
  check(must(await alice.c.rpc('find_user_by_username', { uname: `carol_${run}`.slice(0, 24) }), 'f').length === 0, 'blocked person hidden from search');
} catch (e) {
  check(false, `error: ${e.message}`);
} finally {
  // Clean up: files first, then accounts (the app does the same).
  for (const u of [alice, bob, carol]) {
    const { data: folders } = await u.c.storage.from('post-media').list(u.id);
    for (const f of folders ?? []) {
      const { data: files } = await u.c.storage.from('post-media').list(`${u.id}/${f.name}`);
      await u.c.storage.from('post-media').remove((files ?? []).map((x) => `${u.id}/${f.name}/${x.name}`));
    }
    const del = await u.c.rpc('delete_my_account');
    check(!del.error, `deleted test account ${u.name}${del.error ? ': ' + del.error.message : ''}`);
  }
  const failed = results.filter(([ok]) => !ok).length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
