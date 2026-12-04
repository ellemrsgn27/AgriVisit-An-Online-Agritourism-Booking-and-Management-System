-- 005_phase2_storage_reviews.sql
-- Phase 2: Supabase Storage buckets, Storage RLS policies, and Verified Tourist Reviews.

-- 1. Storage buckets
insert into storage.buckets (id, name, public)
values
  ('farm-photos', 'farm-photos', true),
  ('experience-photos', 'experience-photos', true),
  ('farm-documents', 'farm-documents', false)
on conflict (id) do nothing;

-- 2. Storage RLS policies on storage.objects
-- Public read access for farm cover photos and experience photos
drop policy if exists "farm_and_experience_photos_public_select" on storage.objects;
create policy "farm_and_experience_photos_public_select"
  on storage.objects
  for select
  to anon, authenticated
  using (bucket_id in ('farm-photos', 'experience-photos'));

-- Farm owners can read their own verification documents (for listing/upsert)
drop policy if exists "owner_storage_select_own_documents" on storage.objects;
create policy "owner_storage_select_own_documents"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'farm-documents'
    and public.current_account_role() = 'owner'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or exists (
        select 1
        from public.farms f
        where f.id::text = (storage.foldername(name))[1]
          and f.owner_id = auth.uid()
      )
    )
  );

-- Farm owners can upload files inside folders matching their user or farm ID
drop policy if exists "owner_storage_insert_own_files" on storage.objects;
create policy "owner_storage_insert_own_files"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id in ('farm-photos', 'experience-photos', 'farm-documents')
    and public.current_account_role() = 'owner'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or exists (
        select 1
        from public.farms f
        where f.id::text = (storage.foldername(name))[1]
          and f.owner_id = auth.uid()
      )
    )
  );

-- Farm owners can update files inside folders matching their user or farm ID
drop policy if exists "owner_storage_update_own_files" on storage.objects;
create policy "owner_storage_update_own_files"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id in ('farm-photos', 'experience-photos', 'farm-documents')
    and public.current_account_role() = 'owner'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or exists (
        select 1
        from public.farms f
        where f.id::text = (storage.foldername(name))[1]
          and f.owner_id = auth.uid()
      )
    )
  )
  with check (
    bucket_id in ('farm-photos', 'experience-photos', 'farm-documents')
    and public.current_account_role() = 'owner'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or exists (
        select 1
        from public.farms f
        where f.id::text = (storage.foldername(name))[1]
          and f.owner_id = auth.uid()
      )
    )
  );

-- Farm owners can delete files inside folders matching their user or farm ID
drop policy if exists "owner_storage_delete_own_files" on storage.objects;
create policy "owner_storage_delete_own_files"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id in ('farm-photos', 'experience-photos', 'farm-documents')
    and public.current_account_role() = 'owner'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or exists (
        select 1
        from public.farms f
        where f.id::text = (storage.foldername(name))[1]
          and f.owner_id = auth.uid()
      )
    )
  );

-- Admins can read all verification documents for farm approval review
drop policy if exists "admin_storage_select_farm_documents" on storage.objects;
create policy "admin_storage_select_farm_documents"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'farm-documents'
    and public.is_admin()
  );

-- 3. Verified tourist reviews table
create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid unique not null references public.bookings(id) on delete cascade,
  farm_id uuid not null references public.farms(id) on delete cascade,
  tourist_id uuid not null references public.accounts(id) on delete cascade,
  rating int not null check (rating between 1 and 5),
  comment text,
  created_at timestamptz not null default now()
);

create index if not exists idx_reviews_farm_created
  on public.reviews (farm_id, created_at desc);

create index if not exists idx_reviews_tourist
  on public.reviews (tourist_id, created_at desc);

grant select on public.reviews to anon;
grant select, insert, update, delete on public.reviews to authenticated;

alter table public.reviews enable row level security;

-- Anyone can read reviews for approved farms
drop policy if exists "reviews_select_approved_farms" on public.reviews;
create policy "reviews_select_approved_farms"
  on public.reviews
  for select
  to anon, authenticated
  using (
    exists (
      select 1
      from public.farms f
      where f.id = farm_id
        and f.status = 'approved'
    )
  );

-- Tourists can read their own reviews (for booking history)
drop policy if exists "reviews_select_tourist_own" on public.reviews;
create policy "reviews_select_tourist_own"
  on public.reviews
  for select
  to authenticated
  using (tourist_id = auth.uid());

-- Farm owners can read reviews left on their own farm
drop policy if exists "reviews_select_owner" on public.reviews;
create policy "reviews_select_owner"
  on public.reviews
  for select
  to authenticated
  using (public.is_farm_owner(farm_id));

-- Tourists can insert a review only for their own completed booking
drop policy if exists "reviews_insert_completed_tourist" on public.reviews;
create policy "reviews_insert_completed_tourist"
  on public.reviews
  for insert
  to authenticated
  with check (
    tourist_id = auth.uid()
    and exists (
      select 1
      from public.bookings b
      where b.id = booking_id
        and b.tourist_id = auth.uid()
        and b.farm_id = farm_id
        and b.status = 'completed'
    )
  );

-- Admins can manage all reviews for moderation
drop policy if exists "reviews_admin_all" on public.reviews;
create policy "reviews_admin_all"
  on public.reviews
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Safe display names (first name + last initial) for public farm reviews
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
      f.status = 'approved'
      or f.owner_id = auth.uid()
      or public.is_admin()
    );
$$;

revoke all on function public.get_farm_reviewer_names(uuid) from public;
grant execute on function public.get_farm_reviewer_names(uuid) to anon, authenticated;
