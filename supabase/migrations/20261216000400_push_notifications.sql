-- Push notifications: every row in public.notifications is also sent to the
-- recipient's phones through Expo's push service. pg_net makes the HTTP call
-- asynchronously, so a slow push never slows down commenting or reacting.
-- (Guarded so the SQL tests can run on plain Postgres, where tests/local_stub.sql fakes net.http_post.)
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net;
  end if;
end $$;

alter table public.profiles
  add column push_enabled boolean not null default true;

create function public.send_push_for_notification()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  actor_name text;
  body_text text;
  messages jsonb;
begin
  if not exists (select 1 from public.profiles where id = new.recipient and push_enabled) then
    return new;
  end if;

  select display_name into actor_name from public.profiles where id = new.actor;
  body_text := coalesce(actor_name, 'Someone') || ' ' || case new.type
    when 'friend_request'  then 'sent you a friend request'
    when 'friend_accepted' then 'is now your friend'
    when 'comment'         then 'commented on your post'
    when 'reply'           then 'replied to your comment'
    when 'reaction'        then 'sent a heart to your post'
  end;

  select jsonb_agg(jsonb_build_object(
           'to', t.token,
           'title', 'openmedia',
           'body', body_text,
           'sound', 'default',
           'data', jsonb_build_object('type', new.type, 'post_id', new.post_id)))
    into messages
    from public.push_tokens t
   where t.user_id = new.recipient and t.platform in ('ios', 'android');

  if messages is not null then
    perform net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      body := messages,
      headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb
    );
  end if;
  return new;
end;
$$;

create trigger notifications_push after insert on public.notifications
  for each row execute function public.send_push_for_notification();
