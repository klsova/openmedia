-- Narrow lookups for people who are not (yet) your friends.
-- Profiles of non-friends are hidden by RLS, so these return only the minimum
-- needed for a friend request, an invite or a notification.

-- The other person in a friend request that involves you.
create function public.profile_for_request(request_id uuid)
returns table (id uuid, username text, display_name text, avatar_path text)
language sql stable security definer set search_path = public
as $$
  select p.id, p.username, p.display_name, p.avatar_path
  from public.friend_requests r
  join public.profiles p
    on p.id = case when r.from_user = auth.uid() then r.to_user else r.from_user end
  where r.id = request_id
    and auth.uid() in (r.from_user, r.to_user);
$$;

-- Who made a still-valid invite, so the invite page can say "Alice invited you".
create function public.invite_preview(invite_code text)
returns table (id uuid, username text, display_name text, avatar_path text)
language sql stable security definer set search_path = public
as $$
  select p.id, p.username, p.display_name, p.avatar_path
  from public.invites i
  join public.profiles p on p.id = i.created_by
  where i.code = invite_code
    and i.expires_at > now()
    and i.uses < i.max_uses;
$$;
grant execute on function public.invite_preview(text) to anon;

-- Your notifications with the actor's minimal profile.
create function public.get_notifications(max_rows int default 50)
returns table (
  id uuid,
  type public.notification_type,
  post_id uuid,
  read_at timestamptz,
  created_at timestamptz,
  actor_profile jsonb
)
language sql stable security definer set search_path = public
as $$
  select n.id, n.type, n.post_id, n.read_at, n.created_at,
         jsonb_build_object('id', p.id, 'username', p.username,
                            'display_name', p.display_name, 'avatar_path', p.avatar_path)
  from public.notifications n
  join public.profiles p on p.id = n.actor
  where n.recipient = auth.uid()
    and not public.is_blocked_either(n.actor, auth.uid())
  order by n.created_at desc
  limit least(greatest(max_rows, 1), 100);
$$;
