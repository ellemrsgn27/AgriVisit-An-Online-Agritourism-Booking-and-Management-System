-- 003_rls_policies.sql
-- Grants, non-recursive RLS helper functions, auth-to-accounts sync trigger,
-- and Row Level Security policies for all 9 AgriVisit tables.

-- 1. Schema and table privileges
grant usage on schema public to anon, authenticated;

revoke all on public.accounts, public.bookings, public.payments, public.tickets from anon;

grant select on
  public.categories,
  public.farms,
  public.experiences,
  public.experience_slots,
  public.opening_days
to anon;

grant select, insert, update, delete on
  public.categories,
  public.farms,
  public.experiences,
  public.experience_slots,
  public.opening_days
to authenticated;

grant select, insert, update on
  public.accounts,
  public.bookings,
  public.payments,
  public.tickets
to authenticated;

-- 2. Non-recursive SECURITY DEFINER helper functions
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.accounts
    where id = auth.uid()
      and role = 'admin'
      and status = 'active'
  );
$$;

create or replace function public.current_account_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role
  from public.accounts
  where id = auth.uid();
$$;

create or replace function public.current_account_status()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select status
  from public.accounts
  where id = auth.uid();
$$;

create or replace function public.is_farm_owner(target_farm_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.farms
    where id = target_farm_id
      and owner_id = auth.uid()
  );
$$;

create or replace function public.owns_experience(target_experience_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.experiences e
    join public.farms f on f.id = e.farm_id
    where e.id = target_experience_id
      and f.owner_id = auth.uid()
  );
$$;

create or replace function public.is_booking_tourist(target_booking_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.bookings
    where id = target_booking_id
      and tourist_id = auth.uid()
  );
$$;

create or replace function public.is_booking_farm_owner(target_booking_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.bookings b
    join public.farms f on f.id = b.farm_id
    where b.id = target_booking_id
      and f.owner_id = auth.uid()
  );
$$;

create or replace function public.farm_approval_unchanged(
  target_farm_id uuid,
  new_status text,
  new_approved_at timestamptz,
  new_approved_by uuid
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.farms
    where id = target_farm_id
      and status = new_status
      and approved_at is not distinct from new_approved_at
      and approved_by is not distinct from new_approved_by
  );
$$;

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
  );
$$;

revoke all on function
  public.is_admin(),
  public.current_account_role(),
  public.current_account_status(),
  public.is_farm_owner(uuid),
  public.owns_experience(uuid),
  public.is_booking_tourist(uuid),
  public.is_booking_farm_owner(uuid),
  public.farm_approval_unchanged(uuid, text, timestamptz, uuid),
  public.has_booked_slot(uuid)
from public;

grant execute on function
  public.is_admin(),
  public.current_account_role(),
  public.current_account_status(),
  public.is_farm_owner(uuid),
  public.owns_experience(uuid),
  public.is_booking_tourist(uuid),
  public.is_booking_farm_owner(uuid),
  public.farm_approval_unchanged(uuid, text, timestamptz, uuid),
  public.has_booked_slot(uuid)
to anon, authenticated;

-- 3. Sync new auth.users sign-ups into public.accounts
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

  return new;
end;
$$;

revoke all on function public.handle_new_auth_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_auth_user();

-- 4. Enable Row Level Security on all 9 tables
alter table public.accounts enable row level security;
alter table public.farms enable row level security;
alter table public.categories enable row level security;
alter table public.experiences enable row level security;
alter table public.experience_slots enable row level security;
alter table public.opening_days enable row level security;
alter table public.bookings enable row level security;
alter table public.payments enable row level security;
alter table public.tickets enable row level security;

-- 5. RLS Policies

-- accounts
drop policy if exists "accounts_select_own" on public.accounts;
create policy "accounts_select_own"
  on public.accounts
  for select
  to authenticated
  using (id = auth.uid());

drop policy if exists "accounts_insert_own" on public.accounts;
create policy "accounts_insert_own"
  on public.accounts
  for insert
  to authenticated
  with check (
    id = auth.uid()
    and (
      (role = 'tourist' and status = 'active')
      or (role = 'owner' and status = 'pending')
    )
  );

drop policy if exists "accounts_update_own" on public.accounts;
create policy "accounts_update_own"
  on public.accounts
  for update
  to authenticated
  using (id = auth.uid())
  with check (
    id = auth.uid()
    and role = public.current_account_role()
    and status = public.current_account_status()
  );

drop policy if exists "accounts_admin_all" on public.accounts;
create policy "accounts_admin_all"
  on public.accounts
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- categories
drop policy if exists "categories_select_public" on public.categories;
create policy "categories_select_public"
  on public.categories
  for select
  to anon, authenticated
  using (is_archived = false);

drop policy if exists "categories_admin_all" on public.categories;
create policy "categories_admin_all"
  on public.categories
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- farms
drop policy if exists "farms_select_approved" on public.farms;
create policy "farms_select_approved"
  on public.farms
  for select
  to anon, authenticated
  using (status = 'approved');

drop policy if exists "farms_select_owner" on public.farms;
create policy "farms_select_owner"
  on public.farms
  for select
  to authenticated
  using (owner_id = auth.uid());

drop policy if exists "farms_insert_owner" on public.farms;
create policy "farms_insert_owner"
  on public.farms
  for insert
  to authenticated
  with check (
    owner_id = auth.uid()
    and status = 'pending'
    and approved_at is null
    and approved_by is null
  );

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

drop policy if exists "farms_admin_all" on public.farms;
create policy "farms_admin_all"
  on public.farms
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- experiences
drop policy if exists "experiences_select_public" on public.experiences;
create policy "experiences_select_public"
  on public.experiences
  for select
  to anon, authenticated
  using (
    status = 'published'
    and exists (
      select 1
      from public.farms f
      where f.id = farm_id
        and f.status = 'approved'
    )
  );

drop policy if exists "experiences_owner_all" on public.experiences;
create policy "experiences_owner_all"
  on public.experiences
  for all
  to authenticated
  using (public.is_farm_owner(farm_id))
  with check (public.is_farm_owner(farm_id));

drop policy if exists "experiences_admin_all" on public.experiences;
create policy "experiences_admin_all"
  on public.experiences
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- experience_slots
drop policy if exists "experience_slots_select_public" on public.experience_slots;
create policy "experience_slots_select_public"
  on public.experience_slots
  for select
  to anon, authenticated
  using (
    is_open = true
    and exists (
      select 1
      from public.experiences e
      join public.farms f on f.id = e.farm_id
      where e.id = experience_id
        and e.status = 'published'
        and f.status = 'approved'
    )
  );

drop policy if exists "experience_slots_select_booked_tourist" on public.experience_slots;
create policy "experience_slots_select_booked_tourist"
  on public.experience_slots
  for select
  to authenticated
  using (public.has_booked_slot(id));

drop policy if exists "experience_slots_owner_all" on public.experience_slots;
create policy "experience_slots_owner_all"
  on public.experience_slots
  for all
  to authenticated
  using (public.owns_experience(experience_id))
  with check (public.owns_experience(experience_id));

drop policy if exists "experience_slots_admin_all" on public.experience_slots;
create policy "experience_slots_admin_all"
  on public.experience_slots
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- opening_days
drop policy if exists "opening_days_select_public" on public.opening_days;
create policy "opening_days_select_public"
  on public.opening_days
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

drop policy if exists "opening_days_owner_all" on public.opening_days;
create policy "opening_days_owner_all"
  on public.opening_days
  for all
  to authenticated
  using (public.is_farm_owner(farm_id))
  with check (public.is_farm_owner(farm_id));

drop policy if exists "opening_days_admin_all" on public.opening_days;
create policy "opening_days_admin_all"
  on public.opening_days
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- bookings
drop policy if exists "bookings_select_tourist" on public.bookings;
create policy "bookings_select_tourist"
  on public.bookings
  for select
  to authenticated
  using (tourist_id = auth.uid());

drop policy if exists "bookings_insert_tourist" on public.bookings;
create policy "bookings_insert_tourist"
  on public.bookings
  for insert
  to authenticated
  with check (
    tourist_id = auth.uid()
    and status = 'pending'
  );

drop policy if exists "bookings_update_tourist" on public.bookings;
create policy "bookings_update_tourist"
  on public.bookings
  for update
  to authenticated
  using (
    tourist_id = auth.uid()
    and status in ('pending', 'confirmed')
  )
  with check (
    tourist_id = auth.uid()
    and status in ('pending', 'cancelled')
  );

drop policy if exists "bookings_select_owner" on public.bookings;
create policy "bookings_select_owner"
  on public.bookings
  for select
  to authenticated
  using (public.is_farm_owner(farm_id));

drop policy if exists "bookings_update_owner" on public.bookings;
create policy "bookings_update_owner"
  on public.bookings
  for update
  to authenticated
  using (public.is_farm_owner(farm_id))
  with check (public.is_farm_owner(farm_id));

drop policy if exists "bookings_admin_all" on public.bookings;
create policy "bookings_admin_all"
  on public.bookings
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- payments
drop policy if exists "payments_select_tourist" on public.payments;
create policy "payments_select_tourist"
  on public.payments
  for select
  to authenticated
  using (public.is_booking_tourist(booking_id));

drop policy if exists "payments_insert_tourist" on public.payments;
create policy "payments_insert_tourist"
  on public.payments
  for insert
  to authenticated
  with check (public.is_booking_tourist(booking_id));

drop policy if exists "payments_select_owner" on public.payments;
create policy "payments_select_owner"
  on public.payments
  for select
  to authenticated
  using (public.is_booking_farm_owner(booking_id));

drop policy if exists "payments_update_owner" on public.payments;
create policy "payments_update_owner"
  on public.payments
  for update
  to authenticated
  using (public.is_booking_farm_owner(booking_id))
  with check (public.is_booking_farm_owner(booking_id));

drop policy if exists "payments_admin_all" on public.payments;
create policy "payments_admin_all"
  on public.payments
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- tickets
drop policy if exists "tickets_select_tourist" on public.tickets;
create policy "tickets_select_tourist"
  on public.tickets
  for select
  to authenticated
  using (public.is_booking_tourist(booking_id));

drop policy if exists "tickets_select_owner" on public.tickets;
create policy "tickets_select_owner"
  on public.tickets
  for select
  to authenticated
  using (public.is_booking_farm_owner(booking_id));

drop policy if exists "tickets_insert_owner" on public.tickets;
create policy "tickets_insert_owner"
  on public.tickets
  for insert
  to authenticated
  with check (public.is_booking_farm_owner(booking_id));

drop policy if exists "tickets_update_owner" on public.tickets;
create policy "tickets_update_owner"
  on public.tickets
  for update
  to authenticated
  using (public.is_booking_farm_owner(booking_id))
  with check (public.is_booking_farm_owner(booking_id));

drop policy if exists "tickets_admin_all" on public.tickets;
create policy "tickets_admin_all"
  on public.tickets
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- 6. Keep experience_slots.booked_count synchronized with bookings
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
    if new.status in ('pending', 'confirmed', 'completed') then
      update public.experience_slots
      set booked_count = booked_count + new.guests
      where id = new.slot_id;
    end if;
    return new;
  end if;

  if tg_op = 'UPDATE' then
    was_active := old.status in ('pending', 'confirmed', 'completed');
    is_active := new.status in ('pending', 'confirmed', 'completed');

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
    if old.status in ('pending', 'confirmed', 'completed') then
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

