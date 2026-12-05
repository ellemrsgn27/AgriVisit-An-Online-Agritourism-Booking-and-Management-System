-- fix_verification_docs_storage.sql
-- Ensures verification_documents metadata column exists on public.farms,
-- guarantees the private 'farm-documents' Storage bucket exists, and
-- configures owner upload/read + admin read RLS policies on storage.objects.

-- 1. Optional metadata array on public.farms for uploaded verification docs
alter table public.farms
  add column if not exists verification_documents jsonb not null default '[]'::jsonb;

-- 2. Ensure required Storage buckets exist
insert into storage.buckets (id, name, public)
values
  ('farm-photos', 'farm-photos', true),
  ('experience-photos', 'experience-photos', true),
  ('farm-documents', 'farm-documents', false)
on conflict (id) do nothing;

-- 3. Public read access for farm cover and experience photos
drop policy if exists "farm_and_experience_photos_public_select" on storage.objects;
create policy "farm_and_experience_photos_public_select"
  on storage.objects
  for select
  to anon, authenticated
  using (bucket_id in ('farm-photos', 'experience-photos'));

-- 4. Farm owners can read their own verification documents (keyed by owner_id or farm_id)
drop policy if exists "owner_storage_select_own_documents" on storage.objects;
create policy "owner_storage_select_own_documents"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'farm-documents'
    and (
      public.current_account_role() = 'owner'
      or exists (select 1 from public.farms f where f.owner_id = auth.uid())
    )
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

-- 5. Farm owners can upload files under folders matching their user ID or farm ID
drop policy if exists "owner_storage_insert_own_files" on storage.objects;
create policy "owner_storage_insert_own_files"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id in ('farm-photos', 'experience-photos', 'farm-documents')
    and (
      public.current_account_role() = 'owner'
      or exists (select 1 from public.farms f where f.owner_id = auth.uid())
    )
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

-- 6. Farm owners can update files under folders matching their user ID or farm ID
drop policy if exists "owner_storage_update_own_files" on storage.objects;
create policy "owner_storage_update_own_files"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id in ('farm-photos', 'experience-photos', 'farm-documents')
    and (
      public.current_account_role() = 'owner'
      or exists (select 1 from public.farms f where f.owner_id = auth.uid())
    )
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
    and (
      public.current_account_role() = 'owner'
      or exists (select 1 from public.farms f where f.owner_id = auth.uid())
    )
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

-- 7. Farm owners can delete files under folders matching their user ID or farm ID
drop policy if exists "owner_storage_delete_own_files" on storage.objects;
create policy "owner_storage_delete_own_files"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id in ('farm-photos', 'experience-photos', 'farm-documents')
    and (
      public.current_account_role() = 'owner'
      or exists (select 1 from public.farms f where f.owner_id = auth.uid())
    )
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

-- 8. Admins can read/list and sign all verification documents in farm-documents
drop policy if exists "admin_storage_select_farm_documents" on storage.objects;
create policy "admin_storage_select_farm_documents"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'farm-documents'
    and public.is_admin()
  );
