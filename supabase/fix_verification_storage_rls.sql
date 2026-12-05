-- fix_verification_storage_rls.sql
-- Resolves "new row violates row-level security policy" during owner
-- verification document uploads (bucket: 'farm-documents') and ensures
-- upsert + admin review reads work smoothly.

-- 1. Ensure verification_documents JSONB column exists on public.farms
alter table public.farms
  add column if not exists verification_documents jsonb not null default '[]'::jsonb;

-- 2. Ensure farms_update_owner allows owners to update their own farm
--    (including verification_documents) while approval fields stay unchanged
drop policy if exists "farms_update_owner" on public.farms;
create policy "farms_update_owner"
  on public.farms
  for update
  to authenticated
  using (owner_id = auth.uid())
  with check (
    owner_id = auth.uid()
    and public.farm_approval_unchanged(id, status, approved_at, approved_by)
  );

-- 3. Ensure Storage buckets exist with matching exact IDs
insert into storage.buckets (id, name, public)
values
  ('farm-photos', 'farm-photos', true),
  ('experience-photos', 'experience-photos', true),
  ('farm-documents', 'farm-documents', false)
on conflict (id) do nothing;

-- 4. Public read access for farm cover & experience photos
drop policy if exists "farm_and_experience_photos_public_select" on storage.objects;
create policy "farm_and_experience_photos_public_select"
  on storage.objects
  for select
  to anon, authenticated
  using (bucket_id in ('farm-photos', 'experience-photos'));

-- 5. Owners can read their own verification documents (keyed by owner_id or farm_id)
drop policy if exists "owner_storage_select_own_documents" on storage.objects;
create policy "owner_storage_select_own_documents"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'farm-documents'
    and (
      public.is_admin()
      or (storage.foldername(name))[1] = auth.uid()::text
      or exists (
        select 1
        from public.farms f
        where f.id::text = (storage.foldername(name))[1]
          and f.owner_id = auth.uid()
      )
    )
  );

-- 6. Owners can upload (INSERT) verification documents and photos under their user ID or farm ID folder
drop policy if exists "owner_storage_insert_own_files" on storage.objects;
create policy "owner_storage_insert_own_files"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id in ('farm-photos', 'experience-photos', 'farm-documents')
    and (
      public.is_admin()
      or (storage.foldername(name))[1] = auth.uid()::text
      or exists (
        select 1
        from public.farms f
        where f.id::text = (storage.foldername(name))[1]
          and f.owner_id = auth.uid()
      )
    )
  );

-- 7. Owners can overwrite/upsert (UPDATE) verification documents and photos under their user ID or farm ID folder
drop policy if exists "owner_storage_update_own_files" on storage.objects;
create policy "owner_storage_update_own_files"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id in ('farm-photos', 'experience-photos', 'farm-documents')
    and (
      public.is_admin()
      or (storage.foldername(name))[1] = auth.uid()::text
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
      public.is_admin()
      or (storage.foldername(name))[1] = auth.uid()::text
      or exists (
        select 1
        from public.farms f
        where f.id::text = (storage.foldername(name))[1]
          and f.owner_id = auth.uid()
      )
    )
  );

-- 8. Owners can delete files under their user ID or farm ID folder
drop policy if exists "owner_storage_delete_own_files" on storage.objects;
create policy "owner_storage_delete_own_files"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id in ('farm-photos', 'experience-photos', 'farm-documents')
    and (
      public.is_admin()
      or (storage.foldername(name))[1] = auth.uid()::text
      or exists (
        select 1
        from public.farms f
        where f.id::text = (storage.foldername(name))[1]
          and f.owner_id = auth.uid()
      )
    )
  );

-- 9. Admins can read/list and sign all verification documents in farm-documents
drop policy if exists "admin_storage_select_farm_documents" on storage.objects;
create policy "admin_storage_select_farm_documents"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'farm-documents'
    and public.is_admin()
  );

-- 10. Explicit DELETE policy for owner-uploaded verification documents in 'farm-documents'
drop policy if exists "owner_delete_verification_documents" on storage.objects;
create policy "owner_delete_verification_documents"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'farm-documents'
    and (
      public.is_admin()
      or (storage.foldername(name))[1] = auth.uid()::text
      or exists (
        select 1
        from public.farms f
        where f.id::text = (storage.foldername(name))[1]
          and f.owner_id = auth.uid()
      )
    )
  );

