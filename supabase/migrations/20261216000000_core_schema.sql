-- Openmedia core schema: friends-only social network.
-- Every visibility rule goes through public.are_friends(a, b) and Row Level Security,
-- so the app cannot leak a post to a non-friend even if client code has a bug.

-- On hosted Supabase, pgcrypto lives in the "extensions" schema.
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Profiles
-- ---------------------------------------------------------------------------
create table public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  username      text not null unique
                check (username ~ '^[a-z0-9_]{3,24}$'),
  display_name  text not null check (char_length(display_name) between 1 and 60),
  avatar_path   text,
  bio           text check (char_length(bio) <= 280),
  city          text check (char_length(city) <= 80),
  birth_year    int check (birth_year between 1900 and 2100),
  created_at    timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Friendships: one row per pair, user_a < user_b
-- ---------------------------------------------------------------------------
create table public.friendships (
  user_a      uuid not null references public.profiles (id) on delete cascade,
  user_b      uuid not null references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (user_a, user_b),
  check (user_a < user_b)
);
create index friendships_user_b_idx on public.friendships (user_b);

create type public.friend_request_status as enum ('pending', 'accepted', 'declined');

create table public.friend_requests (
  id          uuid primary key default gen_random_uuid(),
  from_user   uuid not null references public.profiles (id) on delete cascade,
  to_user     uuid not null references public.profiles (id) on delete cascade,
  status      public.friend_request_status not null default 'pending',
  created_at  timestamptz not null default now(),
  responded_at timestamptz,
  check (from_user <> to_user)
);
create unique index friend_requests_one_pending
  on public.friend_requests (least(from_user, to_user), greatest(from_user, to_user))
  where status = 'pending';

create table public.invites (
  code        text primary key default translate(encode(extensions.gen_random_bytes(9), 'base64'), '+/', '-_'),
  created_by  uuid not null references public.profiles (id) on delete cascade,
  expires_at  timestamptz not null default now() + interval '14 days',
  max_uses    int not null default 10 check (max_uses between 1 and 100),
  uses        int not null default 0,
  created_at  timestamptz not null default now()
);

create table public.close_friends (
  owner   uuid not null references public.profiles (id) on delete cascade,
  friend  uuid not null references public.profiles (id) on delete cascade,
  primary key (owner, friend)
);

create table public.mutes (
  user_id  uuid not null references public.profiles (id) on delete cascade,
  target   uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, target)
);

create table public.blocks (
  user_id  uuid not null references public.profiles (id) on delete cascade,
  target   uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, target)
);

-- ---------------------------------------------------------------------------
-- Posts, media, comments, reactions
-- ---------------------------------------------------------------------------
create type public.post_audience as enum ('friends', 'close');

create table public.posts (
  id             uuid primary key default gen_random_uuid(),
  author         uuid not null references public.profiles (id) on delete cascade,
  body           text not null default '' check (char_length(body) <= 5000),
  location_name  text check (char_length(location_name) <= 120),
  audience       public.post_audience not null default 'friends',
  created_at     timestamptz not null default now(),
  edited_at      timestamptz,
  deleted_at     timestamptz
);
create index posts_author_created_idx on public.posts (author, created_at desc);

create table public.post_media (
  id            uuid primary key default gen_random_uuid(),
  post_id       uuid not null references public.posts (id) on delete cascade,
  storage_path  text not null,
  width         int,
  height        int,
  position      int not null default 0 check (position between 0 and 9),
  unique (post_id, position)
);

create table public.comments (
  id          uuid primary key default gen_random_uuid(),
  post_id     uuid not null references public.posts (id) on delete cascade,
  author      uuid not null references public.profiles (id) on delete cascade,
  parent_id   uuid references public.comments (id) on delete cascade,
  body        text not null check (char_length(body) between 1 and 2000),
  created_at  timestamptz not null default now(),
  deleted_at  timestamptz
);
create index comments_post_idx on public.comments (post_id, created_at);

create table public.reactions (
  post_id     uuid not null references public.posts (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (post_id, user_id)
);

-- ---------------------------------------------------------------------------
-- Notifications, feed state, push tokens, reports
-- ---------------------------------------------------------------------------
create type public.notification_type as enum
  ('friend_request', 'friend_accepted', 'comment', 'reply', 'reaction');

create table public.notifications (
  id          uuid primary key default gen_random_uuid(),
  recipient   uuid not null references public.profiles (id) on delete cascade,
  actor       uuid not null references public.profiles (id) on delete cascade,
  type        public.notification_type not null,
  post_id     uuid references public.posts (id) on delete cascade,
  comment_id  uuid references public.comments (id) on delete cascade,
  read_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index notifications_recipient_idx on public.notifications (recipient, created_at desc);

create table public.feed_state (
  user_id            uuid primary key references public.profiles (id) on delete cascade,
  last_seen_post_at  timestamptz not null default 'epoch'
);

create table public.push_tokens (
  token       text primary key,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  platform    text not null check (platform in ('ios', 'android', 'web')),
  created_at  timestamptz not null default now()
);

create table public.reports (
  id          uuid primary key default gen_random_uuid(),
  reporter    uuid not null references public.profiles (id) on delete cascade,
  post_id     uuid references public.posts (id) on delete cascade,
  comment_id  uuid references public.comments (id) on delete cascade,
  user_id     uuid references public.profiles (id) on delete cascade,
  reason      text not null check (char_length(reason) between 1 and 1000),
  status      text not null default 'open' check (status in ('open', 'actioned', 'dismissed')),
  created_at  timestamptz not null default now(),
  check (num_nonnulls(post_id, comment_id, user_id) = 1)
);

-- ---------------------------------------------------------------------------
-- Helper functions (security definer so RLS policies can call them cheaply)
-- ---------------------------------------------------------------------------
create function public.are_friends(a uuid, b uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.friendships
    where user_a = least(a, b) and user_b = greatest(a, b)
  );
$$;

create function public.is_blocked_either(a uuid, b uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.blocks
    where (user_id = a and target = b) or (user_id = b and target = a)
  );
$$;

-- Can `viewer` see post `p`? Author always; friends if audience allows.
create function public.can_see_post(p uuid, viewer uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.posts po
    where po.id = p
      and po.deleted_at is null
      and (
        po.author = viewer
        or (
          public.are_friends(po.author, viewer)
          and not public.is_blocked_either(po.author, viewer)
          and (
            po.audience = 'friends'
            or exists (select 1 from public.close_friends cf
                       where cf.owner = po.author and cf.friend = viewer)
          )
        )
      )
  );
$$;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.profiles        enable row level security;
alter table public.friendships     enable row level security;
alter table public.friend_requests enable row level security;
alter table public.invites         enable row level security;
alter table public.close_friends   enable row level security;
alter table public.mutes           enable row level security;
alter table public.blocks          enable row level security;
alter table public.posts           enable row level security;
alter table public.post_media      enable row level security;
alter table public.comments        enable row level security;
alter table public.reactions       enable row level security;
alter table public.notifications   enable row level security;
alter table public.feed_state      enable row level security;
alter table public.push_tokens     enable row level security;
alter table public.reports         enable row level security;

-- Profiles: you and your friends. Usernames are looked up through
-- find_user_by_username() so strangers cannot browse profiles.
create policy profiles_select on public.profiles for select
  using (id = auth.uid() or public.are_friends(id, auth.uid()));
create policy profiles_insert on public.profiles for insert
  with check (id = auth.uid());
create policy profiles_update on public.profiles for update
  using (id = auth.uid()) with check (id = auth.uid());

-- Friendships: see your own; created only through accept functions; either side may delete.
create policy friendships_select on public.friendships for select
  using (auth.uid() in (user_a, user_b));
create policy friendships_delete on public.friendships for delete
  using (auth.uid() in (user_a, user_b));

-- Friend requests: both sides can see; created via send_friend_request();
-- sender can cancel.
create policy friend_requests_select on public.friend_requests for select
  using (auth.uid() in (from_user, to_user));
create policy friend_requests_delete on public.friend_requests for delete
  using (auth.uid() = from_user);

-- Invites: owner manages their own invites. Redeeming goes through accept_invite().
create policy invites_owner_all on public.invites for all
  using (created_by = auth.uid()) with check (created_by = auth.uid());

-- Close friends, mutes, blocks, feed_state, push tokens: owner only.
create policy close_friends_owner on public.close_friends for all
  using (owner = auth.uid())
  with check (owner = auth.uid() and public.are_friends(owner, friend));
create policy mutes_owner on public.mutes for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy blocks_owner_select on public.blocks for select
  using (user_id = auth.uid());
create policy blocks_owner_delete on public.blocks for delete
  using (user_id = auth.uid());
create policy feed_state_owner on public.feed_state for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy push_tokens_owner on public.push_tokens for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Posts
create policy posts_select on public.posts for select
  using (public.can_see_post(id, auth.uid()));
create policy posts_insert on public.posts for insert
  with check (author = auth.uid());
create policy posts_update on public.posts for update
  using (author = auth.uid()) with check (author = auth.uid());
create policy posts_delete on public.posts for delete
  using (author = auth.uid());

-- Media follows its post
create policy post_media_select on public.post_media for select
  using (public.can_see_post(post_id, auth.uid()));
create policy post_media_write on public.post_media for all
  using (exists (select 1 from public.posts p where p.id = post_id and p.author = auth.uid()))
  with check (exists (select 1 from public.posts p where p.id = post_id and p.author = auth.uid()));

-- Comments: visible and writable by anyone who can see the post
create policy comments_select on public.comments for select
  using (public.can_see_post(post_id, auth.uid()));
create policy comments_insert on public.comments for insert
  with check (author = auth.uid() and public.can_see_post(post_id, auth.uid()));
create policy comments_update on public.comments for update
  using (author = auth.uid()) with check (author = auth.uid());
create policy comments_delete on public.comments for delete
  using (author = auth.uid()
         or exists (select 1 from public.posts p where p.id = post_id and p.author = auth.uid()));

-- Reactions: friends see who reacted (no count); the count view is author-only.
create policy reactions_select on public.reactions for select
  using (public.can_see_post(post_id, auth.uid()));
create policy reactions_insert on public.reactions for insert
  with check (user_id = auth.uid() and public.can_see_post(post_id, auth.uid()));
create policy reactions_delete on public.reactions for delete
  using (user_id = auth.uid());

-- Notifications: recipient reads and marks read; rows are written by triggers.
create policy notifications_select on public.notifications for select
  using (recipient = auth.uid());
create policy notifications_update on public.notifications for update
  using (recipient = auth.uid()) with check (recipient = auth.uid());

-- Reports: reporter can create and see their own.
create policy reports_insert on public.reports for insert
  with check (reporter = auth.uid());
create policy reports_select on public.reports for select
  using (reporter = auth.uid());

-- ---------------------------------------------------------------------------
-- RPCs (the only ways to create friendships)
-- ---------------------------------------------------------------------------

-- Look up an exact username; returns minimal info, never a list.
create function public.find_user_by_username(uname text)
returns table (id uuid, username text, display_name text, avatar_path text)
language sql stable security definer set search_path = public
as $$
  select p.id, p.username, p.display_name, p.avatar_path
  from public.profiles p
  where p.username = lower(uname)
    and auth.uid() is not null
    and not public.is_blocked_either(p.id, auth.uid());
$$;

create function public.make_friends(a uuid, b uuid)
returns void
language sql security definer set search_path = public
as $$
  insert into public.friendships (user_a, user_b)
  values (least(a, b), greatest(a, b))
  on conflict do nothing;
$$;
revoke execute on function public.make_friends(uuid, uuid) from public, anon, authenticated;

create function public.send_friend_request(target uuid)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  existing public.friend_requests;
  new_id uuid;
begin
  if me is null then raise exception 'not signed in'; end if;
  if target = me then raise exception 'cannot befriend yourself'; end if;
  if public.is_blocked_either(me, target) then raise exception 'not allowed'; end if;
  if public.are_friends(me, target) then raise exception 'already friends'; end if;

  -- If they already asked me, accept instead.
  select * into existing from public.friend_requests
   where from_user = target and to_user = me and status = 'pending';
  if found then
    perform public.respond_friend_request(existing.id, true);
    return existing.id;
  end if;

  insert into public.friend_requests (from_user, to_user)
  values (me, target)
  returning id into new_id;

  insert into public.notifications (recipient, actor, type)
  values (target, me, 'friend_request');
  return new_id;
end;
$$;

create function public.respond_friend_request(request_id uuid, accept boolean)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  req public.friend_requests;
begin
  select * into req from public.friend_requests
   where id = request_id and to_user = me and status = 'pending'
   for update;
  if not found then raise exception 'request not found'; end if;

  update public.friend_requests
     set status = case when accept then 'accepted'::public.friend_request_status
                       else 'declined'::public.friend_request_status end,
         responded_at = now()
   where id = request_id;

  if accept then
    perform public.make_friends(req.from_user, req.to_user);
    insert into public.notifications (recipient, actor, type)
    values (req.from_user, me, 'friend_accepted');
  end if;
end;
$$;

create function public.accept_invite(invite_code text)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  inv public.invites;
begin
  if me is null then raise exception 'not signed in'; end if;
  select * into inv from public.invites where code = invite_code for update;
  if not found or inv.expires_at < now() or inv.uses >= inv.max_uses then
    raise exception 'invite expired or invalid';
  end if;
  if inv.created_by = me then raise exception 'this is your own invite'; end if;
  if public.is_blocked_either(me, inv.created_by) then raise exception 'not allowed'; end if;

  if not public.are_friends(me, inv.created_by) then
    perform public.make_friends(me, inv.created_by);
    update public.invites set uses = uses + 1 where code = invite_code;
    insert into public.notifications (recipient, actor, type)
    values (inv.created_by, me, 'friend_accepted');
  end if;
  return inv.created_by;
end;
$$;

-- Unfriend: removes the friendship and the close-friends entries both ways.
create function public.unfriend(target uuid)
returns void
language sql security definer set search_path = public
as $$
  delete from public.friendships
   where user_a = least(auth.uid(), target) and user_b = greatest(auth.uid(), target);
  delete from public.close_friends
   where (owner = auth.uid() and friend = target) or (owner = target and friend = auth.uid());
$$;

-- Block: unfriend, drop pending requests, record the block.
create function public.block_user(target uuid)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is null or target = auth.uid() then raise exception 'not allowed'; end if;
  perform public.unfriend(target);
  delete from public.friend_requests
   where status = 'pending'
     and ((from_user = auth.uid() and to_user = target) or (from_user = target and to_user = auth.uid()));
  insert into public.blocks (user_id, target) values (auth.uid(), target)
  on conflict do nothing;
end;
$$;

-- ---------------------------------------------------------------------------
-- The feed: friends' posts, newest first, cursor-paged. No ranking.
-- ---------------------------------------------------------------------------
create function public.get_feed(before timestamptz default null, page_size int default 20)
returns setof public.posts
language sql stable security invoker set search_path = public
as $$
  select po.*
  from public.posts po
  where po.deleted_at is null
    and (po.author = auth.uid() or public.are_friends(po.author, auth.uid()))
    and not exists (select 1 from public.mutes m
                    where m.user_id = auth.uid() and m.target = po.author)
    and (before is null or po.created_at < before)
  order by po.created_at desc
  limit least(greatest(page_size, 1), 50);
$$;

-- Reaction count, only for the post's author.
create function public.reaction_count(p uuid)
returns int
language sql stable security definer set search_path = public
as $$
  select case
    when exists (select 1 from public.posts where id = p and author = auth.uid())
    then (select count(*)::int from public.reactions where post_id = p)
    else null
  end;
$$;

-- ---------------------------------------------------------------------------
-- Notification triggers for comments and reactions
-- ---------------------------------------------------------------------------
create function public.notify_on_comment()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  post_author uuid;
  parent_author uuid;
begin
  select author into post_author from public.posts where id = new.post_id;
  if post_author <> new.author then
    insert into public.notifications (recipient, actor, type, post_id, comment_id)
    values (post_author, new.author, 'comment', new.post_id, new.id);
  end if;
  if new.parent_id is not null then
    select author into parent_author from public.comments where id = new.parent_id;
    if parent_author <> new.author and parent_author <> post_author then
      insert into public.notifications (recipient, actor, type, post_id, comment_id)
      values (parent_author, new.author, 'reply', new.post_id, new.id);
    end if;
  end if;
  return new;
end;
$$;
create trigger comments_notify after insert on public.comments
  for each row execute function public.notify_on_comment();

-- Only one level of replies.
create function public.enforce_reply_depth()
returns trigger
language plpgsql set search_path = public
as $$
begin
  if new.parent_id is not null and exists (
    select 1 from public.comments c
    where c.id = new.parent_id and (c.parent_id is not null or c.post_id <> new.post_id)
  ) then
    raise exception 'replies can only be one level deep';
  end if;
  return new;
end;
$$;
create trigger comments_reply_depth before insert on public.comments
  for each row execute function public.enforce_reply_depth();

create function public.notify_on_reaction()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  post_author uuid;
begin
  select author into post_author from public.posts where id = new.post_id;
  if post_author <> new.user_id then
    insert into public.notifications (recipient, actor, type, post_id)
    values (post_author, new.user_id, 'reaction', new.post_id);
  end if;
  return new;
end;
$$;
create trigger reactions_notify after insert on public.reactions
  for each row execute function public.notify_on_reaction();

-- Keep edited_at honest.
create function public.touch_edited_at()
returns trigger
language plpgsql
as $$
begin
  if new.body is distinct from old.body or new.location_name is distinct from old.location_name then
    new.edited_at := now();
  end if;
  return new;
end;
$$;
create trigger posts_touch_edited before update on public.posts
  for each row execute function public.touch_edited_at();

-- ---------------------------------------------------------------------------
-- Storage: private buckets for avatars and post photos.
-- Paths: avatars/<user_id>/<file>, post-media/<author_id>/<post_id>/<file>
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', false), ('post-media', 'post-media', false)
on conflict (id) do nothing;

create policy "owner uploads own files" on storage.objects for insert
  with check (
    bucket_id in ('avatars', 'post-media')
    and (storage.foldername(name))[1] = auth.uid()::text
  );
create policy "owner deletes own files" on storage.objects for delete
  using (
    bucket_id in ('avatars', 'post-media')
    and (storage.foldername(name))[1] = auth.uid()::text
  );
create policy "friends read avatars" on storage.objects for select
  using (
    bucket_id = 'avatars'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.are_friends(((storage.foldername(name))[1])::uuid, auth.uid())
    )
  );
create policy "viewers read post media" on storage.objects for select
  using (
    bucket_id = 'post-media'
    and public.can_see_post(((storage.foldername(name))[2])::uuid, auth.uid())
  );
