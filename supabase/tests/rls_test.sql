-- Behaviour tests for the friends-only rules. Run after local_stub.sql + migrations.
\set ON_ERROR_STOP on
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on all functions in schema public to authenticated;
revoke execute on function public.make_friends(uuid, uuid) from authenticated;

insert into auth.users values
  ('00000000-0000-0000-0000-00000000000a'),
  ('00000000-0000-0000-0000-00000000000b'),
  ('00000000-0000-0000-0000-00000000000c');
insert into public.profiles (id, username, display_name) values
  ('00000000-0000-0000-0000-00000000000a', 'alice', 'Alice'),
  ('00000000-0000-0000-0000-00000000000b', 'bob', 'Bob'),
  ('00000000-0000-0000-0000-00000000000c', 'carol', 'Carol');

create function pg_temp.as_user(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u, false); end $$;
create function pg_temp.check(ok boolean, label text) returns void language plpgsql as $$
begin
  if not ok then raise exception 'FAIL: %', label; end if;
  raise notice 'ok: %', label;
end $$;

set role authenticated;

-- Alice posts; nobody else can see it yet
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into public.posts (author, body) values (auth.uid(), 'hello friends') returning id;
-- Soft delete of a just-made post works too
insert into public.posts (author, body) values (auth.uid(), 'oops') ;
update public.posts set deleted_at = now() where body = 'oops';
delete from public.posts where body = 'oops';
select pg_temp.check((select count(*) from public.posts) = 1, 'author sees own post');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.check((select count(*) from public.posts) = 0, 'stranger cannot see post');
select pg_temp.check((select count(*) from public.profiles) = 1, 'stranger sees only own profile');
select pg_temp.check((select count(*) from public.find_user_by_username('alice')) = 1, 'exact username lookup works');

-- Bob cannot create a friendship directly
do $$ begin
  begin
    insert into public.friendships values ('00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-00000000000b');
    raise exception 'FAIL: direct friendship insert allowed';
  exception when insufficient_privilege then raise notice 'ok: direct friendship insert blocked';
  end;
end $$;

-- Bob sends a request, Alice accepts
select public.send_friend_request('00000000-0000-0000-0000-00000000000a');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.check((select display_name from public.profile_for_request((select id from public.friend_requests where status = 'pending'))) = 'Bob', 'recipient sees requester name');
select pg_temp.check((select count(*) from public.get_notifications() where type = 'friend_request') = 1, 'friend request notification with actor');
select public.respond_friend_request((select id from public.friend_requests where status = 'pending'), true);
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.check((select count(*) from public.get_feed()) = 1, 'friend sees post in feed');
select pg_temp.check(public.reaction_count((select id from public.posts limit 1)) is null, 'friend cannot see reaction count');
insert into public.reactions (post_id, user_id) select id, auth.uid() from public.posts;
insert into public.comments (post_id, author, body) select id, auth.uid(), 'nice!' from public.posts;

-- Alice gets notifications and the count
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into public.push_tokens (token, user_id, platform) values ('ExponentPushToken[alice]', auth.uid(), 'ios');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
insert into public.comments (post_id, author, body) select id, auth.uid(), 'second!' from public.posts where body = 'hello friends';
reset role;
select pg_temp.check((select count(*) from net.sent where body->0->>'to' = 'ExponentPushToken[alice]' and body->0->>'body' = 'Bob commented on your post') = 1, 'push sent to author phone');
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.check(public.reaction_count((select id from public.posts limit 1)) = 1, 'author sees reaction count');
select pg_temp.check((select count(*) from public.notifications where type in ('comment','reaction')) = 3, 'author notified of comments and reaction');

-- Close-friends post hidden from Bob
insert into public.posts (author, body, audience) values (auth.uid(), 'close only', 'close');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.check((select count(*) from public.get_feed()) = 1, 'close-friends post hidden from non-close friend');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into public.close_friends values (auth.uid(), '00000000-0000-0000-0000-00000000000b');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.check((select count(*) from public.get_feed()) = 2, 'close friend sees close post');

-- Invite flow: Alice invites Carol
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into public.invites (code, created_by) values ('testcode', auth.uid());
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.check((select display_name from public.invite_preview('testcode')) = 'Alice', 'invite preview shows inviter');
select pg_temp.check((select count(*) from public.get_feed()) = 0, 'carol sees nothing before invite');
select public.accept_invite('testcode');
select pg_temp.check((select count(*) from public.get_feed()) = 1, 'carol sees friends post after invite');
select pg_temp.check((select count(*) from public.comments) = 2, 'carol sees comments on visible post');

-- Mute hides from feed, block removes friendship
select public.block_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.check((select count(*) from public.get_feed()) = 0, 'block removes posts');
select pg_temp.check(not public.are_friends('00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-00000000000c'), 'block removes friendship');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.check((select count(*) from public.find_user_by_username('carol')) = 0, 'blocked user hidden from lookup');

select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
insert into public.mutes (user_id, target) values (auth.uid(), '00000000-0000-0000-0000-00000000000a');
select pg_temp.check((select count(*) from public.get_feed()) = 0, 'mute hides from feed');

-- Bob cannot edit Alice's post
update public.posts set body = 'hacked';
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.check((select count(*) from public.posts where body = 'hacked') = 0, 'friend cannot edit others post');

-- Moderation: only admins can list and act on reports
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
insert into public.reports (reporter, post_id, reason)
  select auth.uid(), id, 'test report' from public.posts where body = 'hello friends';
do $$ begin
  begin perform public.list_reports(); raise exception 'FAIL: non-admin listed reports';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
    raise notice 'ok: non-admin cannot list reports';
  end;
end $$;
reset role;
insert into public.admins values ('00000000-0000-0000-0000-00000000000a');
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.check((select count(*) from public.list_reports()) = 1, 'admin sees open report');
select public.resolve_report((select id from public.list_reports() limit 1), 'hide');
select pg_temp.check((select count(*) from public.list_reports()) = 0, 'resolved report leaves the queue');
reset role;
select pg_temp.check((select deleted_at is not null from public.posts where body = 'hello friends'), 'hide removes the post');
set role authenticated;

-- Deleting an account removes everything that person owns
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select public.delete_my_account();
reset role;
select pg_temp.check((select count(*) from public.profiles where username = 'bob') = 0, 'deleted account profile gone');
select pg_temp.check((select count(*) from public.comments) = 0, 'deleted account comments gone');
select pg_temp.check((select count(*) from public.friendships) = 0, 'deleted account friendships gone');
\echo ALL RLS TESTS PASSED
