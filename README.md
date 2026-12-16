# openmedia

A social app for keeping up with your real friends, and nothing else.

- **Friends only.** Every connection is mutual and accepted. No follows, no public profiles, no follower counts.
- **A feed that ends.** Friends' posts, newest first, no ranking. When you reach what you saw last time, it says "You're all caught up".
- **No ads, no reels, no trends, no influencers.**

The full product plan lives in the [Openmedia product plan](https://claude.ai/artifact/HVxLTFViPBwDEnYKv55TrM).

## What's in here

| Path | What it is |
| --- | --- |
| `apps/app` | The app for iOS, Android and web: Expo (React Native) with Expo Router, TypeScript |
| `supabase/migrations` | Postgres schema, Row Level Security rules, and the RPCs for friends, invites and the feed |
| `supabase/tests` | SQL tests that prove the friends-only rules hold (runs on plain Postgres) |
| `supabase/config.jsonc` | Local Supabase CLI config |

Who can see what is decided in the database by Row Level Security, not in app code. A post is visible
only to its author and to friends its audience allows (all friends, or the close-friends list).
Friendships can only be created by accepting a request or an invite link.

## Run it

### 1. Create the backend (Supabase)

1. Create a project at [supabase.com](https://supabase.com) (an EU region if your users are in the EU).
2. Link and push the schema from the repo root:

   ```sh
   npx supabase login
   npx supabase link --project-ref <your-project-ref>
   npx supabase db push --remote
   ```

3. In the Supabase dashboard, under Authentication > URL Configuration, add your web URL
   (for local dev `http://localhost:8081`) and `openmedia://` to the redirect URLs.

### 2. Start the app

```sh
cd apps/app
cp .env.example .env      # fill in the project URL and anon key from Settings > API
npm install
npx expo start            # press w for web, or scan the QR code with Expo Go
```

### 3. Run the database tests

The tests run against any plain Postgres 15+ (no Docker needed):

```sh
PGHOST=localhost PGUSER=postgres supabase/tests/run.sh
```

## Checks

```sh
cd apps/app
npx tsc --noEmit
npx expo export --platform web   # confirms the web bundle builds
```

## Status

MVP phase 2 ("Core MVP" in the plan) is in progress. Done: email sign-up, profile setup with a 13+ age
check, invite links and QR codes, friend requests by exact username, mute, unfriend, block, posts with
up to 10 photos (resized, location data stripped), all-friends or close-friends audience, a chronological
feed that ends, comments with one level of replies, hearts with the count shown only to the author,
activity notifications, friend profiles, reporting posts.

Also done: data export and account deletion, phone push notifications (needs `npx eas-cli init` once for an Expo project id). Next: an admin page for reports, Apple and Google
sign-in, and app store builds with EAS.
