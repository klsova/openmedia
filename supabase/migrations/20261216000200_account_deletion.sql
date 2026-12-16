-- Delete your own account. Everything you own cascades from auth.users:
-- profile, posts, photos rows, comments, hearts, friendships, invites, notifications.
-- The app removes your files from Storage first (Storage files are not deleted by SQL).
create function public.delete_my_account()
returns void
language plpgsql security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'not signed in'; end if;
  delete from auth.users where id = me;
end;
$$;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
