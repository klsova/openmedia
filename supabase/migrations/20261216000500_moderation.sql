-- Moderation for the pilot: admins see open reports and can hide reported content.
create table public.admins (
  user_id uuid primary key references public.profiles (id) on delete cascade
);
alter table public.admins enable row level security;
create policy admins_self on public.admins for select using (user_id = auth.uid());

create function public.is_admin()
returns boolean
language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.admins where user_id = auth.uid()); $$;

-- Open reports with enough context to decide. Admin only.
create function public.list_reports()
returns table (
  id uuid, reason text, created_at timestamptz,
  reporter_name text,
  post_id uuid, post_body text, post_author_name text,
  comment_id uuid, comment_body text,
  user_id uuid, user_name text
)
language plpgsql stable security definer set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'admins only'; end if;
  return query
    select r.id, r.reason, r.created_at,
           rp.display_name,
           r.post_id, po.body, pa.display_name,
           r.comment_id, c.body,
           r.user_id, ru.display_name
    from public.reports r
    join public.profiles rp on rp.id = r.reporter
    left join public.posts po on po.id = r.post_id
    left join public.profiles pa on pa.id = po.author
    left join public.comments c on c.id = r.comment_id
    left join public.profiles ru on ru.id = r.user_id
    where r.status = 'open'
    order by r.created_at;
end;
$$;

-- 'hide' removes the reported post or comment; 'dismiss' keeps it.
create function public.resolve_report(report_id uuid, action text)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  rep public.reports;
begin
  if not public.is_admin() then raise exception 'admins only'; end if;
  if action not in ('hide', 'dismiss') then raise exception 'unknown action'; end if;
  select * into rep from public.reports where id = report_id for update;
  if not found then raise exception 'report not found'; end if;
  if action = 'hide' then
    update public.posts set deleted_at = now() where id = rep.post_id;
    update public.comments set deleted_at = now() where id = rep.comment_id;
  end if;
  update public.reports set status = case when action = 'hide' then 'actioned' else 'dismissed' end
   where id = report_id;
end;
$$;
