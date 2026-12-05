-- fix_owner_registration.sql
-- Guarantee that farm owner registration always creates both the pending
-- public.accounts row AND the pending public.farms row (plus default weekend
-- opening_days), even when Supabase Auth email confirmation delays client
-- session creation.

-- 0. Drop legacy 3-province check constraint so all Philippine provinces succeed
alter table public.farms
  drop constraint if exists farms_province_check;

-- 1. Helper to derive a readable farm pin from raw_user_meta_data
create or replace function public.extract_owner_farm_pin(meta jsonb)
returns text
language sql
immutable
as $$
  select coalesce(
    nullif(trim(coalesce(meta ->> 'farm_pin', meta ->> 'pin', '')), ''),
    case
      when nullif(trim(coalesce(meta ->> 'latitude', '')), '') is not null
        and nullif(trim(coalesce(meta ->> 'longitude', '')), '') is not null
      then trim(meta ->> 'latitude') || ', ' || trim(meta ->> 'longitude')
      else null
    end
  );
$$;

-- 2. Trigger function: auth.users -> public.accounts + public.farms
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
  meta_full text;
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
  requested_role := lower(coalesce(new.raw_user_meta_data ->> 'role', 'tourist'));
  assigned_role := case
    when requested_role in ('owner', 'farm_owner') then 'owner'
    else 'tourist'
  end;
  assigned_status := case when assigned_role = 'owner' then 'pending' else 'active' end;

  meta_full := nullif(trim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), '');
  meta_first := nullif(trim(coalesce(new.raw_user_meta_data ->> 'first_name', '')), '');
  meta_last := nullif(trim(coalesce(new.raw_user_meta_data ->> 'last_name', '')), '');

  if meta_first is null and meta_full is not null then
    meta_first := split_part(meta_full, ' ', 1);
  end if;

  if meta_last is null and meta_full is not null and position(' ' in meta_full) > 0 then
    meta_last := nullif(trim(substring(meta_full from position(' ' in meta_full) + 1)), '');
  end if;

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
      meta_farm_province := coalesce(
        nullif(trim(coalesce(new.raw_user_meta_data ->> 'farm_province', new.raw_user_meta_data ->> 'province', '')), ''),
        'Batangas'
      );
      meta_farm_address := coalesce(
        nullif(trim(coalesce(new.raw_user_meta_data ->> 'farm_address', new.raw_user_meta_data ->> 'address', '')), ''),
        'Pending verification address'
      );
      meta_farm_pin := public.extract_owner_farm_pin(coalesce(new.raw_user_meta_data, '{}'::jsonb));
      meta_farm_intro := coalesce(
        nullif(trim(coalesce(
          new.raw_user_meta_data ->> 'farm_intro',
          new.raw_user_meta_data ->> 'description',
          new.raw_user_meta_data ->> 'tagline',
          ''
        )), ''),
        meta_farm_name || ' in ' || meta_farm_city || ', ' || meta_farm_province
      );
      meta_farm_photo := coalesce(
        nullif(trim(coalesce(new.raw_user_meta_data ->> 'farm_photo_url', '')), ''),
        '/images/story/farm-landscape.jpg'
      );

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
      returning id into created_farm_id;

      insert into public.opening_days (farm_id, weekday, opens_at, closes_at, is_closed) values
        (created_farm_id, 0, '08:00', '17:00', false),
        (created_farm_id, 6, '08:00', '17:00', false);
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_auth_user();

revoke all on function public.handle_new_auth_user() from public, anon, authenticated;

-- 3. SECURITY DEFINER RPC callable on first owner login or from Admin Approvals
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
  v_farm_province := coalesce(
    nullif(trim(coalesce(v_auth_meta ->> 'farm_province', v_auth_meta ->> 'province', '')), ''),
    'Batangas'
  );
  v_farm_address := coalesce(
    nullif(trim(coalesce(v_auth_meta ->> 'farm_address', v_auth_meta ->> 'address', '')), ''),
    'Pending verification address'
  );
  v_farm_pin := public.extract_owner_farm_pin(v_auth_meta);
  v_farm_intro := coalesce(
    nullif(trim(coalesce(
      v_auth_meta ->> 'farm_intro',
      v_auth_meta ->> 'description',
      v_auth_meta ->> 'tagline',
      ''
    )), ''),
    v_farm_name || ' · Farm profile submitted for administrator verification.'
  );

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
    '/images/story/farm-landscape.jpg',
    'pending'
  )
  returning id into v_created_farm_id;

  insert into public.opening_days (farm_id, weekday, opens_at, closes_at, is_closed) values
    (v_created_farm_id, 0, '08:00', '17:00', false),
    (v_created_farm_id, 6, '08:00', '17:00', false);

  return v_created_farm_id;
end;
$$;

revoke all on function public.sync_owner_farm_from_auth(uuid) from public, anon;
grant execute on function public.sync_owner_farm_from_auth(uuid) to authenticated;

-- 4. Backfill any existing owner accounts currently missing a public.farms row
do $$
declare
  r_owner record;
  v_meta jsonb;
  v_name text;
  v_city text;
  v_province text;
  v_address text;
  v_pin text;
  v_intro text;
  v_farm_id uuid;
begin
  for r_owner in
    select a.id, a.first_name, a.last_name
    from public.accounts a
    where a.role = 'owner'
      and not exists (
        select 1 from public.farms f where f.owner_id = a.id
      )
  loop
    select coalesce(u.raw_user_meta_data, '{}'::jsonb)
    into v_meta
    from auth.users u
    where u.id = r_owner.id;

    v_name := coalesce(
      nullif(trim(coalesce(v_meta ->> 'farm_name', '')), ''),
      nullif(trim(coalesce(r_owner.first_name, '') || ' ' || coalesce(r_owner.last_name, '')), '') || ' Farm',
      'New Partner Farm'
    );
    v_city := coalesce(
      nullif(trim(coalesce(v_meta ->> 'farm_city', v_meta ->> 'city', '')), ''),
      'Pending city'
    );
    v_province := coalesce(
      nullif(trim(coalesce(v_meta ->> 'farm_province', v_meta ->> 'province', '')), ''),
      'Batangas'
    );
    v_address := coalesce(
      nullif(trim(coalesce(v_meta ->> 'farm_address', v_meta ->> 'address', '')), ''),
      'Pending verification address'
    );
    v_pin := public.extract_owner_farm_pin(v_meta);
    v_intro := coalesce(
      nullif(trim(coalesce(
        v_meta ->> 'farm_intro',
        v_meta ->> 'description',
        v_meta ->> 'tagline',
        ''
      )), ''),
      v_name || ' · Farm profile submitted for administrator verification.'
    );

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
      r_owner.id,
      v_name,
      v_intro,
      v_city,
      v_province,
      v_address,
      v_pin,
      '/images/story/farm-landscape.jpg',
      'pending'
    )
    returning id into v_farm_id;

    insert into public.opening_days (farm_id, weekday, opens_at, closes_at, is_closed) values
      (v_farm_id, 0, '08:00', '17:00', false),
      (v_farm_id, 6, '08:00', '17:00', false);
  end loop;
end $$;
