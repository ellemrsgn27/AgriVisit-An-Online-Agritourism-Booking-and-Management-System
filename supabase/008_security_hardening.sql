-- =============================================================================
-- 008_security_hardening.sql
-- Comprehensive database, RPC, RLS, storage, and schema hardening migration.
-- Fully idempotent: safe to run in Supabase SQL Editor on existing databases.
-- =============================================================================

create extension if not exists "pgcrypto";

-- -----------------------------------------------------------------------------
-- 1. Bookings status support for 'checked_in' + synced slot capacity trigger
-- -----------------------------------------------------------------------------
do $$
declare
  r record;
begin
  for r in
    select conname
    from pg_constraint
    where conrelid = 'public.bookings'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%status%'
      and pg_get_constraintdef(oid) ilike '%pending%'
  loop
    execute format('alter table public.bookings drop constraint if exists %I', r.conname);
  end loop;

  alter table public.bookings
    add constraint bookings_status_check
    check (status in ('pending', 'confirmed', 'checked_in', 'completed', 'cancelled', 'declined'));
end $$;

create or replace function public.sync_slot_booked_count()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  was_active boolean;
  is_active boolean;
begin
  if tg_op = 'INSERT' then
    if new.status in ('pending', 'confirmed', 'checked_in', 'completed') then
      update public.experience_slots
      set booked_count = booked_count + new.guests
      where id = new.slot_id;
    end if;
    return new;
  end if;

  if tg_op = 'UPDATE' then
    was_active := old.status in ('pending', 'confirmed', 'checked_in', 'completed');
    is_active := new.status in ('pending', 'confirmed', 'checked_in', 'completed');

    if old.slot_id = new.slot_id then
      if was_active and not is_active then
        update public.experience_slots
        set booked_count = greatest(0, booked_count - old.guests)
        where id = old.slot_id;
      elsif not was_active and is_active then
        update public.experience_slots
        set booked_count = booked_count + new.guests
        where id = new.slot_id;
      elsif was_active and is_active and old.guests <> new.guests then
        update public.experience_slots
        set booked_count = greatest(0, booked_count + (new.guests - old.guests))
        where id = new.slot_id;
      end if;
    else
      if was_active then
        update public.experience_slots
        set booked_count = greatest(0, booked_count - old.guests)
        where id = old.slot_id;
      end if;
      if is_active then
        update public.experience_slots
        set booked_count = booked_count + new.guests
        where id = new.slot_id;
      end if;
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    if old.status in ('pending', 'confirmed', 'checked_in', 'completed') then
      update public.experience_slots
      set booked_count = greatest(0, booked_count - old.guests)
      where id = old.slot_id;
    end if;
    return old;
  end if;

  return null;
end;
$$;

revoke all on function public.sync_slot_booked_count() from public, anon, authenticated;

drop trigger if exists trg_sync_slot_booked_count on public.bookings;
create trigger trg_sync_slot_booked_count
  after insert or update of status, guests, slot_id or delete on public.bookings
  for each row
  execute function public.sync_slot_booked_count();

-- Prevent duplicate active bookings by the same tourist for the same slot
do $$
begin
  if not exists (
    select 1
    from pg_indexes
    where schemaname = 'public'
      and indexname = 'idx_bookings_active_tourist_slot'
  ) then
    if not exists (
      select 1
      from public.bookings
      where tourist_id is not null
        and status in ('pending', 'confirmed')
      group by tourist_id, slot_id
      having count(*) > 1
    ) then
      create unique index idx_bookings_active_tourist_slot
        on public.bookings (tourist_id, slot_id)
        where status in ('pending', 'confirmed') and tourist_id is not null;
    end if;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 2. BEFORE UPDATE trigger guarding immutable booking fields & post-check-in cancel
-- -----------------------------------------------------------------------------
create or replace function public.guard_booking_updates()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.is_admin() then
    return new;
  end if;

  if new.total is distinct from old.total
     or new.booking_fee is distinct from old.booking_fee
     or new.price_per_guest is distinct from old.price_per_guest
     or new.guests is distinct from old.guests
     or new.slot_id is distinct from old.slot_id
     or new.farm_id is distinct from old.farm_id
     or new.tourist_id is distinct from old.tourist_id
  then
    raise exception 'Immutable booking fields cannot be modified.';
  end if;

  if new.status = 'cancelled' and (
    old.checked_in_at is not null
    or old.status in ('checked_in', 'completed')
    or exists (
      select 1
      from public.tickets t
      where t.booking_id = old.id
        and t.used_at is not null
    )
  ) then
    raise exception 'Checked-in or completed bookings cannot be cancelled.';
  end if;

  return new;
end;
$$;

revoke all on function public.guard_booking_updates() from public, anon, authenticated;

drop trigger if exists trg_guard_booking_updates on public.bookings;
create trigger trg_guard_booking_updates
  before update on public.bookings
  for each row
  execute function public.guard_booking_updates();

-- -----------------------------------------------------------------------------
-- 3. Atomic Server-Side Booking, Cancellation & Gate Check-In RPCs
-- -----------------------------------------------------------------------------
create or replace function public.create_tourist_booking_atomic(
  p_farm_id uuid,
  p_experience_id uuid,
  p_slot_id uuid,
  p_guests int,
  p_guest_first_name text,
  p_guest_last_name text,
  p_guest_email text,
  p_guest_phone text,
  p_payment_method text,
  p_apply_perk boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_account record;
  v_farm record;
  v_exp record;
  v_slot record;
  v_completed_visits int := 0;
  v_booking_fee numeric(10,2) := 100.00;
  v_price_per_guest numeric(10,2);
  v_total numeric(10,2);
  v_ref text;
  v_ticket_code text;
  v_cancel_free_until timestamptz;
  v_booking public.bookings%rowtype;
  v_payment public.payments%rowtype;
  v_ticket public.tickets%rowtype;
  v_first_name text := trim(coalesce(p_guest_first_name, ''));
  v_last_name text := trim(coalesce(p_guest_last_name, ''));
  v_email text := trim(coalesce(p_guest_email, ''));
  v_phone text := trim(coalesce(p_guest_phone, ''));
begin
  if v_uid is null then
    raise exception 'Please sign in to complete your booking.';
  end if;

  select id, role, status
  into v_account
  from public.accounts
  where id = v_uid;

  if not found or v_account.role <> 'tourist' or v_account.status <> 'active' then
    raise exception 'Only active tourist accounts can create bookings.';
  end if;

  if p_guests is null or p_guests < 1 then
    raise exception 'Guest count must be at least 1.';
  end if;

  if p_payment_method not in ('gcash', 'maya', 'cash') then
    raise exception 'Unsupported payment method selected.';
  end if;

  if v_first_name = '' or v_last_name = '' or v_email = '' or v_phone = '' then
    raise exception 'Guest name, email, and mobile number are required.';
  end if;

  select id, status
  into v_farm
  from public.farms
  where id = p_farm_id;

  if not found or v_farm.status <> 'approved' then
    raise exception 'This farm is not currently open for bookings.';
  end if;

  select id, farm_id, price_per_guest, max_guests, status
  into v_exp
  from public.experiences
  where id = p_experience_id
    and farm_id = p_farm_id;

  if not found or v_exp.status <> 'published' then
    raise exception 'This experience is not currently available for booking.';
  end if;

  if p_guests > v_exp.max_guests then
    raise exception 'Guest count exceeds the maximum allowed for this experience.';
  end if;

  -- Lock slot row to prevent concurrent overselling
  select *
  into v_slot
  from public.experience_slots
  where id = p_slot_id
    and experience_id = p_experience_id
  for update;

  if not found then
    raise exception 'The selected schedule slot could not be found.';
  end if;

  if not v_slot.is_open then
    raise exception 'The selected schedule slot is no longer open.';
  end if;

  if v_slot.slot_date < current_date then
    raise exception 'Cannot book a schedule slot in the past.';
  end if;

  if (v_slot.capacity - v_slot.booked_count) < p_guests then
    raise exception 'Not enough spots remain for the selected schedule.';
  end if;

  if exists (
    select 1
    from public.bookings
    where tourist_id = v_uid
      and slot_id = p_slot_id
      and status in ('pending', 'confirmed')
  ) then
    raise exception 'You already have an active booking for this schedule slot.';
  end if;

  -- Compute Harvester Level 2 perk eligibility strictly server-side
  select count(*)
  into v_completed_visits
  from public.bookings
  where tourist_id = v_uid
    and status in ('completed', 'checked_in');

  v_price_per_guest := coalesce(v_exp.price_per_guest, 0);
  if coalesce(p_apply_perk, false) and v_completed_visits >= 3 then
    v_booking_fee := 0.00;
  else
    v_booking_fee := 100.00;
  end if;
  v_total := (v_price_per_guest * p_guests) + v_booking_fee;

  v_ref := 'AGV-' || to_char(now(), 'YYYYMMDD') || '-' || upper(encode(gen_random_bytes(3), 'hex'));
  v_ticket_code := 'TKT-AGV-' || upper(encode(gen_random_bytes(6), 'hex'));

  v_cancel_free_until := greatest(
    now(),
    ((v_slot.slot_date + v_slot.starts_at) at time zone 'Asia/Manila') - interval '24 hours'
  );

  insert into public.bookings (
    ref,
    tourist_id,
    farm_id,
    experience_id,
    slot_id,
    guest_first_name,
    guest_last_name,
    guest_email,
    guest_phone,
    guests,
    price_per_guest,
    booking_fee,
    total,
    payment_method,
    status,
    cancel_free_until
  )
  values (
    v_ref,
    v_uid,
    p_farm_id,
    p_experience_id,
    p_slot_id,
    v_first_name,
    v_last_name,
    v_email,
    v_phone,
    p_guests,
    v_price_per_guest,
    v_booking_fee,
    v_total,
    p_payment_method,
    'pending',
    v_cancel_free_until
  )
  returning * into v_booking;

  insert into public.payments (
    booking_id,
    provider,
    provider_ref,
    amount,
    status,
    paid_at
  )
  values (
    v_booking.id,
    p_payment_method,
    null,
    v_total,
    'pending',
    null
  )
  returning * into v_payment;

  insert into public.tickets (
    booking_id,
    code
  )
  values (
    v_booking.id,
    v_ticket_code
  )
  returning * into v_ticket;

  return jsonb_build_object(
    'booking', to_jsonb(v_booking),
    'payment', to_jsonb(v_payment),
    'ticket', to_jsonb(v_ticket)
  );
end;
$$;

revoke all on function public.create_tourist_booking_atomic(
  uuid, uuid, uuid, int, text, text, text, text, text, boolean
) from public, anon;
grant execute on function public.create_tourist_booking_atomic(
  uuid, uuid, uuid, int, text, text, text, text, text, boolean
) to authenticated;

create or replace function public.cancel_tourist_booking_atomic(
  p_booking_id uuid,
  p_reason text default 'Cancelled by guest'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_booking public.bookings%rowtype;
begin
  if v_uid is null then
    raise exception 'Please sign in to cancel your booking.';
  end if;

  select *
  into v_booking
  from public.bookings
  where id = p_booking_id
    and tourist_id = v_uid
  for update;

  if not found then
    raise exception 'Booking could not be found.';
  end if;

  if v_booking.status not in ('pending', 'confirmed') then
    raise exception 'This booking can no longer be cancelled.';
  end if;

  if v_booking.checked_in_at is not null
     or exists (
       select 1
       from public.tickets t
       where t.booking_id = v_booking.id
         and t.used_at is not null
     )
  then
    raise exception 'Checked-in bookings cannot be cancelled.';
  end if;

  perform 1
  from public.experience_slots
  where id = v_booking.slot_id
  for update;

  update public.bookings
  set
    status = 'cancelled',
    cancellation_reason = coalesce(nullif(trim(p_reason), ''), 'Cancelled by guest')
  where id = p_booking_id
  returning * into v_booking;

  return to_jsonb(v_booking);
end;
$$;

revoke all on function public.cancel_tourist_booking_atomic(uuid, text) from public, anon;
grant execute on function public.cancel_tourist_booking_atomic(uuid, text) to authenticated;

create or replace function public.check_in_ticket_atomic(
  p_farm_id uuid,
  p_ticket_code text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_clean_code text;
  v_ticket public.tickets%rowtype;
  v_booking public.bookings%rowtype;
  v_now timestamptz := now();
begin
  if v_uid is null then
    raise exception 'Please sign in to verify gate passes.';
  end if;

  if not (
    public.is_admin()
    or (
      public.current_account_role() = 'owner'
      and public.current_account_status() = 'active'
      and public.is_farm_owner(p_farm_id)
    )
  ) then
    raise exception 'Your owner account is not authorized to check in guests for this farm.';
  end if;

  v_clean_code := trim(regexp_replace(trim(coalesce(p_ticket_code, '')), '^AGV-PASS:', '', 'i'));
  if v_clean_code = '' then
    raise exception 'Please provide a valid ticket code.';
  end if;

  select t.*
  into v_ticket
  from public.tickets t
  join public.bookings b on b.id = t.booking_id
  where b.farm_id = p_farm_id
    and upper(t.code) = upper(v_clean_code)
  for update of t, b;

  if not found then
    raise exception 'No matching QR pass was found for this farm.';
  end if;

  select *
  into v_booking
  from public.bookings
  where id = v_ticket.booking_id
  for update;

  if v_ticket.used_at is not null or v_booking.checked_in_at is not null or v_booking.status = 'checked_in' then
    raise exception 'This QR pass has already been checked in.';
  end if;

  if v_booking.status <> 'confirmed' then
    raise exception 'Only confirmed bookings can be checked in at the gate.';
  end if;

  update public.tickets
  set used_at = v_now
  where id = v_ticket.id
  returning * into v_ticket;

  update public.bookings
  set
    status = 'checked_in',
    checked_in_at = v_now
  where id = v_booking.id
  returning * into v_booking;

  update public.payments
  set
    status = 'paid',
    paid_at = coalesce(paid_at, v_now)
  where booking_id = v_booking.id
    and status = 'pending';

  return jsonb_build_object(
    'ticket', to_jsonb(v_ticket),
    'booking', to_jsonb(v_booking)
  );
end;
$$;

revoke all on function public.check_in_ticket_atomic(uuid, text) from public, anon;
grant execute on function public.check_in_ticket_atomic(uuid, text) to authenticated;

-- -----------------------------------------------------------------------------
-- 4. Tighten Owner RLS Policies for Bookings, Payments, and Tickets
-- -----------------------------------------------------------------------------
drop policy if exists "bookings_update_owner" on public.bookings;
create policy "bookings_update_owner"
  on public.bookings
  for update
  to authenticated
  using (
    public.is_farm_owner(farm_id)
    and public.current_account_role() = 'owner'
    and public.current_account_status() = 'active'
  )
  with check (
    public.is_farm_owner(farm_id)
    and public.current_account_role() = 'owner'
    and public.current_account_status() = 'active'
  );

drop policy if exists "payments_update_owner" on public.payments;
create policy "payments_update_owner"
  on public.payments
  for update
  to authenticated
  using (
    public.is_booking_farm_owner(booking_id)
    and public.current_account_role() = 'owner'
    and public.current_account_status() = 'active'
  )
  with check (
    public.is_booking_farm_owner(booking_id)
    and public.current_account_role() = 'owner'
    and public.current_account_status() = 'active'
  );

drop policy if exists "tickets_insert_owner" on public.tickets;
create policy "tickets_insert_owner"
  on public.tickets
  for insert
  to authenticated
  with check (
    public.is_booking_farm_owner(booking_id)
    and public.current_account_role() = 'owner'
    and public.current_account_status() = 'active'
  );

drop policy if exists "tickets_update_owner" on public.tickets;
create policy "tickets_update_owner"
  on public.tickets
  for update
  to authenticated
  using (
    public.is_booking_farm_owner(booking_id)
    and public.current_account_role() = 'owner'
    and public.current_account_status() = 'active'
  )
  with check (
    public.is_booking_farm_owner(booking_id)
    and public.current_account_role() = 'owner'
    and public.current_account_status() = 'active'
  );

-- -----------------------------------------------------------------------------
-- 5. Storage Bucket Limits & Restored Owner Role/Status Storage RLS
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('farm-photos', 'farm-photos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/gif']),
  ('experience-photos', 'experience-photos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/gif']),
  ('farm-documents', 'farm-documents', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
set
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "owner_delete_verification_documents" on storage.objects;

drop policy if exists "owner_storage_select_own_documents" on storage.objects;
create policy "owner_storage_select_own_documents"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'farm-documents'
    and (
      public.is_admin()
      or (
        public.current_account_role() = 'owner'
        and public.current_account_status() = 'active'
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
    )
  );

drop policy if exists "owner_storage_insert_own_files" on storage.objects;
create policy "owner_storage_insert_own_files"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id in ('farm-photos', 'experience-photos', 'farm-documents')
    and (
      public.is_admin()
      or (
        public.current_account_role() = 'owner'
        and public.current_account_status() = 'active'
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
    )
  );

drop policy if exists "owner_storage_update_own_files" on storage.objects;
create policy "owner_storage_update_own_files"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id in ('farm-photos', 'experience-photos', 'farm-documents')
    and (
      public.is_admin()
      or (
        public.current_account_role() = 'owner'
        and public.current_account_status() = 'active'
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
    )
  )
  with check (
    bucket_id in ('farm-photos', 'experience-photos', 'farm-documents')
    and (
      public.is_admin()
      or (
        public.current_account_role() = 'owner'
        and public.current_account_status() = 'active'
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
    )
  );

drop policy if exists "owner_storage_delete_own_files" on storage.objects;
create policy "owner_storage_delete_own_files"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id in ('farm-photos', 'experience-photos', 'farm-documents')
    and (
      public.is_admin()
      or (
        public.current_account_role() = 'owner'
        and public.current_account_status() = 'active'
        and (
          (storage.foldername(name))[1] = auth.uid()::text
          or exists (
            select 1
            from public.farms f
            where f.id::text = (storage.foldername(name))[1]
              and f.owner_id = auth.uid()
          )
        )
        and (
          bucket_id <> 'farm-documents'
          or not exists (
            select 1
            from public.farms f
            where f.owner_id = auth.uid()
              and f.status = 'approved'
          )
        )
      )
    )
  );

-- -----------------------------------------------------------------------------
-- 6. Deduplicate farms per owner, enforce UNIQUE (owner_id), harden sync triggers
-- -----------------------------------------------------------------------------
do $$
declare
  v_dup record;
  v_keep_id uuid;
begin
  for v_dup in
    select owner_id
    from public.farms
    group by owner_id
    having count(*) > 1
  loop
    select id
    into v_keep_id
    from public.farms
    where owner_id = v_dup.owner_id
    order by
      case when status = 'approved' then 0 else 1 end,
      created_at asc
    limit 1;

    update public.experiences
    set farm_id = v_keep_id
    where farm_id in (
      select id from public.farms where owner_id = v_dup.owner_id and id <> v_keep_id
    );

    update public.bookings
    set farm_id = v_keep_id
    where farm_id in (
      select id from public.farms where owner_id = v_dup.owner_id and id <> v_keep_id
    );

    if to_regclass('public.reviews') is not null then
      update public.reviews
      set farm_id = v_keep_id
      where farm_id in (
        select id from public.farms where owner_id = v_dup.owner_id and id <> v_keep_id
      );
    end if;

    delete from public.opening_days
    where farm_id in (
      select id from public.farms where owner_id = v_dup.owner_id and id <> v_keep_id
    );

    delete from public.farms
    where owner_id = v_dup.owner_id
      and id <> v_keep_id;
  end loop;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'farms_owner_id_unique'
      and conrelid = 'public.farms'::regclass
  ) then
    alter table public.farms
      add constraint farms_owner_id_unique unique (owner_id);
  end if;
end $$;

create or replace function public.sanitize_farm_photo_url(raw_url text)
returns text
language plpgsql
immutable
as $$
declare
  cleaned text := trim(coalesce(raw_url, ''));
begin
  if cleaned = '' then
    return '/images/story/farm-landscape.jpg';
  end if;

  if cleaned ~* '^https://[^\s]+$' or cleaned ~ '^/[^\s]+$' then
    return cleaned;
  end if;

  return '/images/story/farm-landscape.jpg';
end;
$$;

create or replace function public.sanitize_farm_province(raw_province text)
returns text
language plpgsql
immutable
as $$
declare
  cleaned text := trim(coalesce(raw_province, ''));
begin
  if cleaned <> ''
     and char_length(cleaned) between 2 and 80
     and cleaned ~ '^[A-Za-zÀ-ÿ0-9 .''-]+$'
  then
    return cleaned;
  end if;

  return 'Batangas';
end;
$$;

revoke all on function public.sanitize_farm_photo_url(text) from public, anon, authenticated;
revoke all on function public.sanitize_farm_province(text) from public, anon, authenticated;

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  requested_role text;
  assigned_role text;
  assigned_status text;
  meta_first text;
  meta_last text;
  meta_farm_name text;
  meta_farm_city text;
  meta_farm_province text;
  meta_farm_address text;
  meta_farm_pin text;
  meta_farm_intro text;
  meta_farm_photo text;
  created_farm_id uuid;
begin
  requested_role := coalesce(new.raw_user_meta_data ->> 'role', 'tourist');
  assigned_role := case when requested_role = 'owner' then 'owner' else 'tourist' end;
  assigned_status := case when assigned_role = 'owner' then 'pending' else 'active' end;

  meta_first := nullif(trim(coalesce(new.raw_user_meta_data ->> 'first_name', '')), '');
  meta_last := nullif(trim(coalesce(new.raw_user_meta_data ->> 'last_name', '')), '');

  if meta_first is null then
    meta_first := coalesce(nullif(split_part(coalesce(new.email, ''), '@', 1), ''), 'AgriVisit');
  end if;

  if meta_last is null then
    meta_last := 'User';
  end if;

  insert into public.accounts (id, first_name, last_name, email, phone, role, status)
  values (
    new.id,
    meta_first,
    meta_last,
    new.email,
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'phone', new.phone, '')), ''),
    assigned_role,
    assigned_status
  )
  on conflict (id) do nothing;

  if assigned_role = 'owner' then
    meta_farm_name := nullif(trim(coalesce(new.raw_user_meta_data ->> 'farm_name', '')), '');

    if meta_farm_name is not null and not exists (
      select 1 from public.farms where owner_id = new.id
    ) then
      meta_farm_city := coalesce(
        nullif(trim(coalesce(new.raw_user_meta_data ->> 'farm_city', new.raw_user_meta_data ->> 'city', '')), ''),
        'Pending city'
      );
      meta_farm_province := public.sanitize_farm_province(
        coalesce(new.raw_user_meta_data ->> 'farm_province', new.raw_user_meta_data ->> 'province')
      );
      meta_farm_address := coalesce(
        nullif(trim(coalesce(new.raw_user_meta_data ->> 'farm_address', new.raw_user_meta_data ->> 'address', '')), ''),
        'Pending verification address'
      );
      meta_farm_pin := nullif(trim(coalesce(new.raw_user_meta_data ->> 'farm_pin', '')), '');
      meta_farm_intro := coalesce(
        nullif(trim(coalesce(new.raw_user_meta_data ->> 'farm_intro', '')), ''),
        meta_farm_name || ' in ' || meta_farm_city || ', ' || meta_farm_province
      );
      meta_farm_photo := public.sanitize_farm_photo_url(new.raw_user_meta_data ->> 'farm_photo_url');

      insert into public.farms (
        owner_id,
        name,
        intro,
        city,
        province,
        address,
        pin,
        main_photo_url,
        status
      )
      values (
        new.id,
        meta_farm_name,
        meta_farm_intro,
        meta_farm_city,
        meta_farm_province,
        meta_farm_address,
        meta_farm_pin,
        meta_farm_photo,
        'pending'
      )
      on conflict (owner_id) do nothing
      returning id into created_farm_id;

      if created_farm_id is not null then
        insert into public.opening_days (farm_id, weekday, opens_at, closes_at, is_closed) values
          (created_farm_id, 0, '08:00', '17:00', false),
          (created_farm_id, 6, '08:00', '17:00', false);
      end if;
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.handle_new_auth_user() from public, anon, authenticated;

create or replace function public.sync_owner_farm_from_auth(target_owner_id uuid default auth.uid())
returns uuid
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_existing_farm_id uuid;
  v_account record;
  v_auth_meta jsonb := '{}'::jsonb;
  v_farm_name text;
  v_farm_city text;
  v_farm_province text;
  v_farm_address text;
  v_farm_pin text;
  v_farm_intro text;
  v_farm_photo text;
  v_created_farm_id uuid;
begin
  if target_owner_id is null then
    return null;
  end if;

  if target_owner_id <> auth.uid() and not public.is_admin() then
    raise exception 'Not authorized to sync farm record for this account.';
  end if;

  select id into v_existing_farm_id
  from public.farms
  where owner_id = target_owner_id
  order by created_at asc
  limit 1;

  if v_existing_farm_id is not null then
    return v_existing_farm_id;
  end if;

  select id, first_name, last_name, role
  into v_account
  from public.accounts
  where id = target_owner_id;

  if not found or v_account.role <> 'owner' then
    return null;
  end if;

  select coalesce(raw_user_meta_data, '{}'::jsonb)
  into v_auth_meta
  from auth.users
  where id = target_owner_id;

  v_farm_name := coalesce(
    nullif(trim(coalesce(v_auth_meta ->> 'farm_name', '')), ''),
    nullif(trim(coalesce(v_account.first_name, '') || ' ' || coalesce(v_account.last_name, '')), '') || ' Farm',
    'New Partner Farm'
  );
  v_farm_city := coalesce(
    nullif(trim(coalesce(v_auth_meta ->> 'farm_city', v_auth_meta ->> 'city', '')), ''),
    'Pending city'
  );
  v_farm_province := public.sanitize_farm_province(
    coalesce(v_auth_meta ->> 'farm_province', v_auth_meta ->> 'province')
  );
  v_farm_address := coalesce(
    nullif(trim(coalesce(v_auth_meta ->> 'farm_address', v_auth_meta ->> 'address', '')), ''),
    'Pending verification address'
  );
  v_farm_pin := nullif(trim(coalesce(v_auth_meta ->> 'farm_pin', '')), '');
  v_farm_intro := coalesce(
    nullif(trim(coalesce(v_auth_meta ->> 'farm_intro', '')), ''),
    v_farm_name || ' · Farm profile submitted for administrator verification.'
  );
  v_farm_photo := public.sanitize_farm_photo_url(v_auth_meta ->> 'farm_photo_url');

  insert into public.farms (
    owner_id,
    name,
    intro,
    city,
    province,
    address,
    pin,
    main_photo_url,
    status
  )
  values (
    target_owner_id,
    v_farm_name,
    v_farm_intro,
    v_farm_city,
    v_farm_province,
    v_farm_address,
    v_farm_pin,
    v_farm_photo,
    'pending'
  )
  on conflict (owner_id) do nothing
  returning id into v_created_farm_id;

  if v_created_farm_id is null then
    select id into v_created_farm_id
    from public.farms
    where owner_id = target_owner_id
    limit 1;
    return v_created_farm_id;
  end if;

  insert into public.opening_days (farm_id, weekday, opens_at, closes_at, is_closed) values
    (v_created_farm_id, 0, '08:00', '17:00', false),
    (v_created_farm_id, 6, '08:00', '17:00', false);

  return v_created_farm_id;
end;
$$;

revoke all on function public.sync_owner_farm_from_auth(uuid) from public, anon;
grant execute on function public.sync_owner_farm_from_auth(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 7. Slot & Review Constraints, Helper Restrictions & Owner Review Visibility
-- -----------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'experience_slots_capacity_positive_check'
      and conrelid = 'public.experience_slots'::regclass
  ) then
    alter table public.experience_slots
      add constraint experience_slots_capacity_positive_check
      check (capacity > 0) not valid;
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'experience_slots_time_order_check'
      and conrelid = 'public.experience_slots'::regclass
  ) then
    alter table public.experience_slots
      add constraint experience_slots_time_order_check
      check (ends_at > starts_at) not valid;
  end if;
end $$;

alter table public.reviews
  add column if not exists is_visible boolean not null default true,
  add column if not exists status text not null default 'published';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'reviews_comment_length_check'
      and conrelid = 'public.reviews'::regclass
  ) then
    alter table public.reviews
      add constraint reviews_comment_length_check
      check (comment is null or char_length(comment) <= 2000) not valid;
  end if;
end $$;

create or replace function public.has_booked_slot(target_slot_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.bookings
    where slot_id = target_slot_id
      and tourist_id = auth.uid()
      and status in ('pending', 'confirmed', 'checked_in', 'completed')
  );
$$;

-- Revoke unnecessary anon execute grants on authenticated-only helper functions
revoke execute on function public.current_account_role() from anon;
revoke execute on function public.current_account_status() from anon;
revoke execute on function public.is_farm_owner(uuid) from anon;
revoke execute on function public.owns_experience(uuid) from anon;
revoke execute on function public.is_booking_tourist(uuid) from anon;
revoke execute on function public.is_booking_farm_owner(uuid) from anon;
revoke execute on function public.farm_approval_unchanged(uuid, text, timestamptz, uuid) from anon;
revoke execute on function public.has_booked_slot(uuid) from anon;

grant execute on function
  public.current_account_role(),
  public.current_account_status(),
  public.is_farm_owner(uuid),
  public.owns_experience(uuid),
  public.is_booking_tourist(uuid),
  public.is_booking_farm_owner(uuid),
  public.farm_approval_unchanged(uuid, text, timestamptz, uuid),
  public.has_booked_slot(uuid)
to authenticated;

-- Align owner review SELECT policy with moderation visibility and allow reviews after check-in
drop policy if exists "reviews_select_owner" on public.reviews;
create policy "reviews_select_owner"
  on public.reviews
  for select
  to authenticated
  using (
    public.is_farm_owner(farm_id)
    and coalesce(is_visible, true) = true
    and coalesce(status, 'published') = 'published'
  );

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
        and b.status in ('completed', 'checked_in')
    )
  );

-- -----------------------------------------------------------------------------
-- 8. Persistent Platform Settings Table (Admin-Only Writes)
-- -----------------------------------------------------------------------------
create table if not exists public.platform_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.accounts(id) on delete set null
);

grant select, insert, update, delete on public.platform_settings to authenticated;

alter table public.platform_settings enable row level security;

drop policy if exists "platform_settings_select_authenticated" on public.platform_settings;
create policy "platform_settings_select_authenticated"
  on public.platform_settings
  for select
  to authenticated
  using (true);

drop policy if exists "platform_settings_admin_insert" on public.platform_settings;
create policy "platform_settings_admin_insert"
  on public.platform_settings
  for insert
  to authenticated
  with check (public.is_admin());

drop policy if exists "platform_settings_admin_update" on public.platform_settings;
create policy "platform_settings_admin_update"
  on public.platform_settings
  for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "platform_settings_admin_delete" on public.platform_settings;
create policy "platform_settings_admin_delete"
  on public.platform_settings
  for delete
  to authenticated
  using (public.is_admin());
