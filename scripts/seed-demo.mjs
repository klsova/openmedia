// Seeds three demo friends (Mia, Jonas, Aino) who are friends with each other,
// with a few posts, photos, comments and hearts, and prints an invite link from each.
// Needs "Confirm email" off while it runs. Passwords are random and not kept:
// these accounts only exist so a real person has friends to see in a demo.
// Usage: SUPABASE_URL=... SUPABASE_KEY=sb_publishable_... APP_URL=https://... node scripts/seed-demo.mjs [image-dir]
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { createClient } from '../apps/app/node_modules/@supabase/supabase-js/dist/index.mjs';

const { SUPABASE_URL: url, SUPABASE_KEY: key, APP_URL: appUrl = '' } = process.env;
const imgDir = process.argv[2];
const tag = Date.now().toString(36).slice(-4);
const must = (r, what) => {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
  return r.data;
};

async function person(username, display_name, city, bio) {
  const c = createClient(url, key, { auth: { persistSession: false } });
  const email = `${username}.${tag}@example.com`;
  must(await c.auth.signUp({ email, password: randomBytes(18).toString('base64url') }), `sign up ${username}`);
  const { data } = await c.auth.getSession();
  if (!data.session) throw new Error('No session: turn "Confirm email" off first');
  const id = data.session.user.id;
  must(await c.from('profiles').insert({ id, username: `${username}_${tag}`, display_name, city, bio, birth_year: 1992 }), `profile ${username}`);
  return { c, id, username: `${username}_${tag}`, display_name };
}

async function post(p, body, { minutesAgo, location, image } = {}) {
  const row = { author: p.id, body, location_name: location ?? null };
  if (minutesAgo) row.created_at = new Date(Date.now() - minutesAgo * 60000).toISOString();
  const { id } = must(await p.c.from('posts').insert(row).select('id').single(), 'post');
  if (image && imgDir) {
    const path = `${p.id}/${id}/${image}`;
    must(await p.c.storage.from('post-media').upload(path, readFileSync(`${imgDir}/${image}`), { contentType: 'image/jpeg' }), 'upload');
    must(await p.c.from('post_media').insert({ post_id: id, storage_path: path, position: 0, width: 1200, height: 900 }), 'media');
  }
  return id;
}

async function befriend(a, b) {
  const { code } = must(await a.c.from('invites').insert({ created_by: a.id }).select('code').single(), 'invite');
  must(await b.c.rpc('accept_invite', { invite_code: code }), 'accept');
}

const mia = await person('mia', 'Mia Korhonen', 'Tampere', 'Lakes, saunas and too many houseplants.');
const jonas = await person('jonas', 'Jonas Berg', 'Turku', 'Cooking my way through grandma’s recipe book.');
const aino = await person('aino', 'Aino Laine', 'Helsinki', 'New city, new job, same old bike.');
await befriend(mia, jonas);
await befriend(mia, aino);
await befriend(jonas, aino);

const p1 = await post(aino, 'First week at the new job done! Everyone is lovely and the office has a sauna. Finland, never change.', { minutesAgo: 40, location: 'Helsinki' });
const p2 = await post(mia, 'Morning swim before work. The lake was 4 degrees and I regret nothing.', { minutesAgo: 180, location: 'Näsijärvi', image: 'lake.jpg' });
const p3 = await post(jonas, 'Made grandma’s karjalanpiirakat for the first time. They look terrible and taste exactly right.', { minutesAgo: 60 * 26 });
const p4 = await post(mia, 'That sunset on the way home though.', { minutesAgo: 60 * 50, image: 'sunset.jpg' });
await post(aino, 'Packing boxes. Who knew I owned 14 mugs?', { minutesAgo: 60 * 24 * 5 });
await post(jonas, 'Weekend hike with the old university crew. Legs: destroyed. Heart: full.', { minutesAgo: 60 * 24 * 6, location: 'Nuuksio', image: 'hike.jpg' });

must(await mia.c.from('comments').insert({ post_id: p1, author: mia.id, body: 'An office sauna?! Congrats Aino!' }), 'c');
must(await jonas.c.from('comments').insert({ post_id: p2, author: jonas.id, body: 'You are not a normal person and I love it' }), 'c');
must(await aino.c.from('comments').insert({ post_id: p3, author: aino.id, body: 'Save me one next time please' }), 'c');
for (const [who, pid] of [[mia, p1], [jonas, p1], [aino, p2], [jonas, p4], [mia, p3]]) {
  must(await who.c.from('reactions').insert({ post_id: pid, user_id: who.id }), 'heart');
}

for (const p of [mia, jonas, aino]) {
  const { code } = must(await p.c.from('invites').insert({ created_by: p.id, max_uses: 5, expires_at: new Date(Date.now() + 30 * 86400000).toISOString() }).select('code').single(), 'invite');
  console.log(`${p.display_name}: ${appUrl}/invite/${code}`);
}
