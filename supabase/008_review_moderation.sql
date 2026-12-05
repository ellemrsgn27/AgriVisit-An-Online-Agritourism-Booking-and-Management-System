-- =============================================================================
-- 008_review_moderation.sql
-- Add moderation visibility/status columns to public.reviews + admin activity log
-- =============================================================================

alter table public.reviews
  add column if not exists is_visible boolean not null default true,
  add column if not exists status text not null default 'published',
  add column if not exists moderated_at timestamptz,
  add column if not exists moderated_by uuid references public.accounts(id) on delete set null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'reviews_status_check'
      and conrelid = 'public.reviews'::regclass
  ) then
    alter table public.reviews
      add constraint reviews_status_check
      check (status in ('published', 'hidden'));
  end if;
end $$;

update public.reviews
set
  is_visible = coalesce(is_visible, true),
  status = case when coalesce(is_visible, true) then 'published' else 'hidden' end
where status is null
   or is_visible is null;

-- Update public SELECT policy so hidden reviews are excluded from public pages
drop policy if exists "reviews_select_approved_farms" on public.reviews;
create policy "reviews_select_approved_farms"
  on public.reviews
  for select
  to anon, authenticated
  using (
    is_visible = true
    and status = 'published'
    and exists (
      select 1
      from public.farms f
      where f.id = farm_id
        and f.status = 'approved'
    )
  );

-- Update safe display-name RPC to respect moderation visibility for non-admins
create or replace function public.get_farm_reviewer_names(target_farm_id uuid)
returns table (
  review_id uuid,
  reviewer_name text
)
language sql
stable
security definer
set search_path = public
as $$
  select
    r.id as review_id,
    trim(
      coalesce(a.first_name, 'Verified') ||
      case
        when coalesce(nullif(trim(a.last_name), ''), '') <> ''
          then ' ' || left(trim(a.last_name), 1) || '.'
        else ''
      end
    ) as reviewer_name
  from public.reviews r
  join public.farms f on f.id = r.farm_id
  join public.accounts a on a.id = r.tourist_id
  where r.farm_id = target_farm_id
    and (
      (
        r.is_visible = true
        and r.status = 'published'
        and (f.status = 'approved' or f.owner_id = auth.uid())
      )
      or public.is_admin()
    );
$$;

revoke all on function public.get_farm_reviewer_names(uuid) from public;
grant execute on function public.get_farm_reviewer_names(uuid) to anon, authenticated;

-- Admin activity log table for moderation & oversight audit trail
create table if not exists public.admin_activity_logs (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid references public.accounts(id) on delete set null,
  action text not null,
  target_type text not null,
  target_id text,
  summary text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_admin_activity_logs_created
  on public.admin_activity_logs (created_at desc);

grant select, insert on public.admin_activity_logs to authenticated;

alter table public.admin_activity_logs enable row level security;

drop policy if exists "admin_activity_logs_admin_select" on public.admin_activity_logs;
create policy "admin_activity_logs_admin_select"
  on public.admin_activity_logs
  for select
  to authenticated
  using (public.is_admin());

drop policy if exists "admin_activity_logs_admin_insert" on public.admin_activity_logs;
create policy "admin_activity_logs_admin_insert"
  on public.admin_activity_logs
  for insert
  to authenticated
  with check (public.is_admin());
