-- Fix: inserting a post and reading it back in the same request (INSERT ... RETURNING,
-- which the app uses) failed, because can_see_post() looks the post up in a snapshot
-- taken before the insert. Authors can always see their own rows directly.
drop policy posts_select on public.posts;
create policy posts_select on public.posts for select
  using (author = auth.uid() or public.can_see_post(id, auth.uid()));
