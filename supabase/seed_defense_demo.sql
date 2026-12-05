-- =============================================================================
-- AgriVisit Defense Demo Seed (Strictly Idempotent, Collision-Proof, Additive)
-- =============================================================================
-- Safe to run multiple times in Supabase SQL Editor (Project: atdvflifrpxpdwppfwjb).
-- Preserves all existing accounts (Maya Santos, von.tourist.test@gmail.com,
-- von.admin.test@gmail.com, Lance Buenviaje, etc.) and uses natural-key lookups
-- + gen_random_uuid() to avoid any primary-key or trigger double-count errors.
-- =============================================================================

do $$
declare
  -- Resolved existing accounts
  v_admin_id uuid;
  v_tourist_id uuid;
  v_tourist_first text := 'Von';
  v_tourist_last text := 'Tourist';
  v_tourist_email text := 'von.tourist.test@gmail.com';
  v_tourist_phone text := '09171234567';
  v_lance_id uuid;

  -- Owner & guest accounts
  v_owner_maya_id uuid;
  v_owner_mateo_id uuid;
  v_owner_bukid_id uuid;
  v_owner_amihan_id uuid;
  v_owner_tala_id uuid;
  v_guest_gabriel_id uuid;
  v_guest_sofia_id uuid;
  v_guest_rafael_id uuid;

  -- Categories
  v_cat_tours uuid;
  v_cat_picking uuid;
  v_cat_workshops uuid;
  v_cat_table uuid;

  -- Farms
  v_hiraya_id uuid;
  v_luntian_id uuid;
  v_bukid_id uuid;
  v_amihan_id uuid;
  v_tala_id uuid;

  -- Experiences (2 published per approved farm)
  v_exp_hiraya_orchard uuid;
  v_exp_hiraya_tablea uuid;
  v_exp_luntian_coffee uuid;
  v_exp_luntian_brunch uuid;
  v_exp_bukid_bloom uuid;
  v_exp_bukid_dyeing uuid;

  -- Slots
  v_slot_hiraya_dec12 uuid;
  v_slot_hiraya_dec19 uuid;
  v_slot_hiraya_tab_dec13 uuid;
  v_slot_hiraya_tab_dec20 uuid;
  v_slot_luntian_dec12 uuid;
  v_slot_luntian_dec19 uuid;
  v_slot_luntian_br_dec13 uuid;
  v_slot_luntian_br_dec20 uuid;
  v_slot_bukid_dec06 uuid;
  v_slot_bukid_dec13 uuid;
  v_slot_bukid_dec20 uuid;
  v_slot_bukid_dye_dec07 uuid;
  v_slot_bukid_dye_dec14 uuid;

  v_slot_h_jul uuid;
  v_slot_h_aug uuid;
  v_slot_h_sep uuid;
  v_slot_h_oct uuid;
  v_slot_h_nov uuid;
  v_slot_l_jul uuid;
  v_slot_l_aug uuid;
  v_slot_l_sep uuid;
  v_slot_l_oct uuid;
  v_slot_l_nov uuid;
  v_slot_b_aug uuid;
  v_slot_b_sep uuid;
  v_slot_b_oct uuid;
  v_slot_b_nov uuid;

  v_booking_id uuid;
begin
  -- ---------------------------------------------------------------------------
  -- 1. Resolve existing accounts dynamically (never wipe or overwrite)
  -- ---------------------------------------------------------------------------
  select id into v_admin_id
  from public.accounts
  where lower(email) = 'von.admin.test@gmail.com'
  limit 1;

  if v_admin_id is null then
    select id into v_admin_id
    from public.accounts
    where role = 'admin'
    order by created_at desc
    limit 1;
  end if;

  if v_admin_id is null then
    insert into public.accounts (first_name, last_name, email, phone, role, status)
    values ('Clara', 'Reyes', 'admin@agrivisit.ph', '09171000001', 'admin', 'active')
    on conflict (email) do nothing;
    select id into v_admin_id from public.accounts where role = 'admin' limit 1;
  end if;

  select id, first_name, last_name, email, coalesce(nullif(trim(phone), ''), '09171234567')
  into v_tourist_id, v_tourist_first, v_tourist_last, v_tourist_email, v_tourist_phone
  from public.accounts
  where lower(email) = 'von.tourist.test@gmail.com'
  limit 1;

  if v_tourist_id is null then
    select id, first_name, last_name, email, coalesce(nullif(trim(phone), ''), '09171234567')
    into v_tourist_id, v_tourist_first, v_tourist_last, v_tourist_email, v_tourist_phone
    from public.accounts
    where role = 'tourist'
    order by created_at desc
    limit 1;
  end if;

  select id into v_lance_id
  from public.accounts
  where role = 'owner'
    and (
      lower(first_name || ' ' || last_name) = 'lance buenviaje'
      or lower(email) like '%lance%'
    )
  limit 1;

  -- Ensure guest & pending owner accounts exist (natural key: email)
  insert into public.accounts (first_name, last_name, email, phone, role, status)
  values
    ('Gabriel', 'Mendoza', 'gabriel.m@gmail.com', '09182000005', 'tourist', 'active'),
    ('Sofia', 'Castillo', 'sofia.c@gmail.com', '09182000006', 'tourist', 'active'),
    ('Rafael', 'Aquino', 'rafael.a@gmail.com', '09182000007', 'tourist', 'active'),
    ('Corazon', 'Magbanua', 'amihan.owner@agrivisit.ph', '09175551101', 'owner', 'pending'),
    ('Danilo', 'Pagaspas', 'tala.owner@agrivisit.ph', '09175551102', 'owner', 'pending')
  on conflict (email) do nothing;

  select id into v_guest_gabriel_id from public.accounts where lower(email) = 'gabriel.m@gmail.com' limit 1;
  select id into v_guest_sofia_id from public.accounts where lower(email) = 'sofia.c@gmail.com' limit 1;
  select id into v_guest_rafael_id from public.accounts where lower(email) = 'rafael.a@gmail.com' limit 1;
  select id into v_owner_amihan_id from public.accounts where lower(email) = 'amihan.owner@agrivisit.ph' limit 1;
  select id into v_owner_tala_id from public.accounts where lower(email) = 'tala.owner@agrivisit.ph' limit 1;

  if v_tourist_id is null then
    v_tourist_id := v_guest_gabriel_id;
    v_tourist_first := 'Gabriel';
    v_tourist_last := 'Mendoza';
    v_tourist_email := 'gabriel.m@gmail.com';
    v_tourist_phone := '09182000005';
  end if;

  -- ---------------------------------------------------------------------------
  -- 2. Resolve or ensure Categories (natural key: name)
  -- ---------------------------------------------------------------------------
  insert into public.categories (name, is_archived) values
    ('Farm tours', false),
    ('Fruit picking', false),
    ('Workshops', false),
    ('Farm-to-table', false)
  on conflict (name) do update set is_archived = false;

  select id into v_cat_tours from public.categories where lower(name) = 'farm tours' limit 1;
  select id into v_cat_picking from public.categories where lower(name) = 'fruit picking' limit 1;
  select id into v_cat_workshops from public.categories where lower(name) = 'workshops' limit 1;
  select id into v_cat_table from public.categories where lower(name) = 'farm-to-table' limit 1;

  -- ---------------------------------------------------------------------------
  -- 3. Resolve Approved Farms & Ensure Bukid & Bloom is Approved
  -- ---------------------------------------------------------------------------
  select id into v_hiraya_id
  from public.farms
  where id = '33333333-3333-4333-8333-333333333301'
     or lower(name) = 'hiraya family farm'
  limit 1;

  if v_hiraya_id is null then
    select id into v_owner_maya_id
    from public.accounts
    where lower(first_name || ' ' || last_name) = 'maya santos'
       or lower(email) = 'maya@hirayafarm.ph'
    limit 1;

    if v_owner_maya_id is null then
      insert into public.accounts (first_name, last_name, email, phone, role, status)
      values ('Maya', 'Santos', 'maya@hirayafarm.ph', '09171000002', 'owner', 'active')
      on conflict (email) do nothing;
      select id into v_owner_maya_id from public.accounts where lower(email) = 'maya@hirayafarm.ph' limit 1;
    end if;

    insert into public.farms (owner_id, name, intro, city, province, address, pin, main_photo_url, status, approved_at, approved_by)
    values (
      v_owner_maya_id, 'Hiraya Family Farm',
      'Family-run calamansi orchard and heritage cacao garden nestled in the cool uplands of Lipa.',
      'Lipa, Batangas', 'Batangas', 'Sitio Maligaya, Brgy. Talisay, Lipa City',
      '13.9411° N, 121.1639° E', 'https://images.unsplash.com/photo-1795286822112-a17385ad8871?auto=format&fit=crop&w=1200&q=80',
      'approved', now() - interval '30 days', v_admin_id
    )
    returning id into v_hiraya_id;
  end if;

  select id into v_luntian_id
  from public.farms
  where id = '33333333-3333-4333-8333-333333333302'
     or lower(name) = 'luntian grove'
  limit 1;

  if v_luntian_id is null then
    insert into public.accounts (first_name, last_name, email, phone, role, status)
    values ('Mateo', 'Villanueva', 'mateo@luntiangrove.ph', '09171000003', 'owner', 'active')
    on conflict (email) do nothing;
    select id into v_owner_mateo_id from public.accounts where lower(email) = 'mateo@luntiangrove.ph' limit 1;

    insert into public.farms (owner_id, name, intro, city, province, address, pin, main_photo_url, status, approved_at, approved_by)
    values (
      v_owner_mateo_id, 'Luntian Grove',
      'Highland specialty coffee estate and mist-covered pine sanctuary overlooking Taal Ridge.',
      'Silang, Cavite', 'Cavite', 'Purok 4, Brgy. Bucal, Silang',
      '14.2306° N, 120.9744° E', 'https://images.unsplash.com/photo-1762686852371-763b689910b2?auto=format&fit=crop&w=1200&q=80',
      'approved', now() - interval '22 days', v_admin_id
    )
    returning id into v_luntian_id;
  end if;

  select id into v_bukid_id
  from public.farms
  where id = '33333333-3333-4333-8333-333333333303'
     or lower(name) = 'bukid & bloom'
  limit 1;

  if v_bukid_id is not null then
    update public.farms
    set status = 'approved',
        approved_at = coalesce(approved_at, now() - interval '15 days'),
        approved_by = coalesce(approved_by, v_admin_id),
        rejection_note = null
    where id = v_bukid_id
      and status <> 'approved';
  else
    if v_lance_id is not null and not exists (select 1 from public.farms where owner_id = v_lance_id) then
      v_owner_bukid_id := v_lance_id;
    else
      insert into public.accounts (first_name, last_name, email, phone, role, status)
      values ('Elena', 'Soriano', 'elena@bukidbloom.ph', '09171000004', 'owner', 'active')
      on conflict (email) do nothing;
      select id into v_owner_bukid_id from public.accounts where lower(email) = 'elena@bukidbloom.ph' limit 1;
    end if;

    insert into public.farms (owner_id, name, intro, city, province, address, pin, main_photo_url, status, approved_at, approved_by)
    values (
      v_owner_bukid_id, 'Bukid & Bloom',
      'Organic edible flower terraces and lakeside herb kitchen at the foothills of Mount Makiling.',
      'Los Baños, Laguna', 'Laguna', 'Km. 63, Brgy. Putho-Tuntungin, Los Baños',
      '14.1658° N, 121.2414° E', 'https://images.unsplash.com/photo-1696777654525-4d7329e4cc17?auto=format&fit=crop&w=1200&q=80',
      'approved', now() - interval '15 days', v_admin_id
    )
    returning id into v_bukid_id;
  end if;

  if not exists (select 1 from public.opening_days where farm_id = v_bukid_id) then
    insert into public.opening_days (farm_id, weekday, opens_at, closes_at, is_closed) values
      (v_bukid_id, 0, '08:30', '17:00', false),
      (v_bukid_id, 5, '08:30', '17:00', false),
      (v_bukid_id, 6, '08:30', '17:00', false);
  end if;

  -- ---------------------------------------------------------------------------
  -- 4. Add 2 Pending Farm Applications for Admin Approvals Queue
  -- ---------------------------------------------------------------------------
  select id into v_amihan_id from public.farms where lower(name) = 'amihan cacao & mango estate' limit 1;
  if v_amihan_id is null then
    insert into public.farms (owner_id, name, intro, city, province, address, pin, main_photo_url, status, created_at)
    values (
      v_owner_amihan_id, 'Amihan Cacao & Mango Estate',
      'Single-origin criollo cacao fermentary and heritage carabao mango grove nestled along Padre Garcia foothills.',
      'Padre Garcia, Batangas', 'Batangas', 'Sitio Malaking Parang, Brgy. Banaba, Padre Garcia',
      '13.8803° N, 121.2133° E', 'https://images.unsplash.com/photo-1781673232370-ece15536d3d3?auto=format&fit=crop&w=1200&q=80',
      'pending', now() - interval '18 hours'
    )
    returning id into v_amihan_id;

    insert into public.opening_days (farm_id, weekday, opens_at, closes_at, is_closed) values
      (v_amihan_id, 0, '08:00', '16:30', false),
      (v_amihan_id, 6, '08:00', '16:30', false);
  end if;

  select id into v_tala_id from public.farms where lower(name) = 'tala highland apiaries' limit 1;
  if v_tala_id is null then
    insert into public.farms (owner_id, name, intro, city, province, address, pin, main_photo_url, status, created_at)
    values (
      v_owner_tala_id, 'Tala Highland Apiaries',
      'Stingless bee sanctuary, raw wildflower honey tasting deck, and upland pollinator meadow in Alfonso.',
      'Alfonso, Cavite', 'Cavite', 'Purok 2, Brgy. Buck Estate, Alfonso',
      '14.1394° N, 120.8550° E', 'https://images.unsplash.com/photo-1777136329498-e309891f5b61?auto=format&fit=crop&w=1200&q=80',
      'pending', now() - interval '6 hours'
    )
    returning id into v_tala_id;

    insert into public.opening_days (farm_id, weekday, opens_at, closes_at, is_closed) values
      (v_tala_id, 0, '08:30', '17:00', false),
      (v_tala_id, 5, '08:30', '17:00', false),
      (v_tala_id, 6, '08:30', '17:00', false);
  end if;

  -- ---------------------------------------------------------------------------
  -- 5. Resolve / Ensure 2 Published Experiences per Approved Farm
  -- ---------------------------------------------------------------------------
  select id into v_exp_hiraya_orchard from public.experiences
  where farm_id = v_hiraya_id and lower(name) like 'orchard walk%' limit 1;
  if v_exp_hiraya_orchard is null then
    insert into public.experiences (farm_id, category_id, name, description, duration_minutes, price_per_guest, max_guests, photo_url, status)
    values (
      v_hiraya_id, v_cat_picking, 'Orchard walk & calamansi picking',
      'Guided morning walk through heirloom citrus groves with a 2kg harvest basket and fresh honey-calamansi refresher.',
      90, 650.00, 15, 'https://images.unsplash.com/photo-1710425923077-1a7120a69eaa?auto=format&fit=crop&w=1200&q=80', 'published'
    )
    returning id into v_exp_hiraya_orchard;
  end if;

  select id into v_exp_hiraya_tablea from public.experiences
  where farm_id = v_hiraya_id and lower(name) like 'tablea roasting%' limit 1;
  if v_exp_hiraya_tablea is null then
    insert into public.experiences (farm_id, category_id, name, description, duration_minutes, price_per_guest, max_guests, photo_url, status)
    values (
      v_hiraya_id, v_cat_workshops, 'Tablea roasting & cacao craft',
      'Roast, crack, and stone-grind Batangas criollo cacao beans into traditional tablea discs to take home.',
      120, 850.00, 12, 'https://images.unsplash.com/photo-1781453641893-e1f7e08f152a?auto=format&fit=crop&w=1200&q=80', 'published'
    )
    returning id into v_exp_hiraya_tablea;
  end if;

  select id into v_exp_luntian_coffee from public.experiences
  where farm_id = v_luntian_id and lower(name) like 'barako%' limit 1;
  if v_exp_luntian_coffee is null then
    insert into public.experiences (farm_id, category_id, name, description, duration_minutes, price_per_guest, max_guests, photo_url, status)
    values (
      v_luntian_id, v_cat_tours, 'Barako shade-grown coffee trail',
      'Walk under towering madre de cacao trees to learn selective cherry harvesting, wet-milling, and pour-over cupping.',
      120, 720.00, 14, 'https://images.unsplash.com/photo-1746623691149-daeff6c67335?auto=format&fit=crop&w=1200&q=80', 'published'
    )
    returning id into v_exp_luntian_coffee;
  end if;

  select id into v_exp_luntian_brunch from public.experiences
  where farm_id = v_luntian_id and lower(name) like 'highland harvest%' limit 1;
  if v_exp_luntian_brunch is null then
    insert into public.experiences (farm_id, category_id, name, description, duration_minutes, price_per_guest, max_guests, photo_url, status)
    values (
      v_luntian_id, v_cat_table, 'Highland harvest brunch table',
      'Four-course seasonal brunch harvested at dawn and served outdoors beneath the Silang pine canopy.',
      150, 950.00, 10, 'https://images.unsplash.com/photo-1758810742561-9d8732eeecd9?auto=format&fit=crop&w=1200&q=80', 'published'
    )
    returning id into v_exp_luntian_brunch;
  end if;

  select id into v_exp_bukid_bloom from public.experiences
  where farm_id = v_bukid_id and lower(name) like 'edible bloom%' limit 1;
  if v_exp_bukid_bloom is null then
    insert into public.experiences (farm_id, category_id, name, description, duration_minutes, price_per_guest, max_guests, photo_url, status)
    values (
      v_bukid_id, v_cat_picking, 'Edible bloom & herb foraging',
      'Snip butterfly pea, nasturtium, and culinary herbs along terraced beds followed by botanical tea blending.',
      90, 580.00, 16, 'https://images.unsplash.com/photo-1784800973189-f5007969c947?auto=format&fit=crop&w=1200&q=80', 'published'
    )
    returning id into v_exp_bukid_bloom;
  else
    update public.experiences set status = 'published' where id = v_exp_bukid_bloom and status <> 'published';
  end if;

  select id into v_exp_bukid_dyeing from public.experiences
  where farm_id = v_bukid_id and lower(name) like 'natural botanical%' limit 1;
  if v_exp_bukid_dyeing is null then
    insert into public.experiences (farm_id, category_id, name, description, duration_minutes, price_per_guest, max_guests, photo_url, status)
    values (
      v_bukid_id, v_cat_workshops, 'Natural botanical dyeing workshop',
      'Extract indigo and marigold pigments from farm-grown flora to dye a raw organic cotton tote bag.',
      150, 920.00, 10, 'https://images.unsplash.com/photo-1685540466252-8c21e7c37624?auto=format&fit=crop&w=1200&q=80', 'published'
    )
    returning id into v_exp_bukid_dyeing;
  else
    update public.experiences set status = 'published' where id = v_exp_bukid_dyeing and status <> 'published';
  end if;

  -- ---------------------------------------------------------------------------
  -- 6. Ensure Upcoming Dec 6–20, 2026 Open Slots + Historical Jul–Nov 2026 Slots
  -- ---------------------------------------------------------------------------
  -- Helper pattern: lookup by (experience_id, slot_date, starts_at) before inserting
  -- Upcoming open slots:
  select id into v_slot_hiraya_dec12 from public.experience_slots where experience_id = v_exp_hiraya_orchard and slot_date = '2026-12-12' and starts_at = '09:00' limit 1;
  if v_slot_hiraya_dec12 is null then
    insert into public.experience_slots (experience_id, slot_date, starts_at, ends_at, capacity, booked_count, is_open)
    values (v_exp_hiraya_orchard, '2026-12-12', '09:00', '10:30', 15, 0, true) returning id into v_slot_hiraya_dec12;
  end if;

  select id into v_slot_hiraya_dec19 from public.experience_slots where experience_id = v_exp_hiraya_orchard and slot_date = '2026-12-19' and starts_at = '09:00' limit 1;
  if v_slot_hiraya_dec19 is null then
    insert into public.experience_slots (experience_id, slot_date, starts_at, ends_at, capacity, booked_count, is_open)
    values (v_exp_hiraya_orchard, '2026-12-19', '09:00', '10:30', 15, 0, true) returning id into v_slot_hiraya_dec19;
  end if;

  select id into v_slot_hiraya_tab_dec13 from public.experience_slots where experience_id = v_exp_hiraya_tablea and slot_date = '2026-12-13' and starts_at = '13:30' limit 1;
  if v_slot_hiraya_tab_dec13 is null then
    insert into public.experience_slots (experience_id, slot_date, starts_at, ends_at, capacity, booked_count, is_open)
    values (v_exp_hiraya_tablea, '2026-12-13', '13:30', '15:30', 12, 0, true) returning id into v_slot_hiraya_tab_dec13;
  end if;

  select id into v_slot_hiraya_tab_dec20 from public.experience_slots where experience_id = v_exp_hiraya_tablea and slot_date = '2026-12-20' and starts_at = '13:30' limit 1;
  if v_slot_hiraya_tab_dec20 is null then
    insert into public.experience_slots (experience_id, slot_date, starts_at, ends_at, capacity, booked_count, is_open)
    values (v_exp_hiraya_tablea, '2026-12-20', '13:30', '15:30', 12, 0, true) returning id into v_slot_hiraya_tab_dec20;
  end if;

  select id into v_slot_luntian_dec12 from public.experience_slots where experience_id = v_exp_luntian_coffee and slot_date = '2026-12-12' and starts_at = '08:30' limit 1;
  if v_slot_luntian_dec12 is null then
    insert into public.experience_slots (experience_id, slot_date, starts_at, ends_at, capacity, booked_count, is_open)
    values (v_exp_luntian_coffee, '2026-12-12', '08:30', '10:30', 14, 0, true) returning id into v_slot_luntian_dec12;
  end if;

  select id into v_slot_luntian_dec19 from public.experience_slots where experience_id = v_exp_luntian_coffee and slot_date = '2026-12-19' and starts_at = '08:30' limit 1;
  if v_slot_luntian_dec19 is null then
    insert into public.experience_slots (experience_id, slot_date, starts_at, ends_at, capacity, booked_count, is_open)
    values (v_exp_luntian_coffee, '2026-12-19', '08:30', '10:30', 14, 0, true) returning id into v_slot_luntian_dec19;
  end if;

  select id into v_slot_luntian_br_dec13 from public.experience_slots where experience_id = v_exp_luntian_brunch and slot_date = '2026-12-13' and starts_at = '10:30' limit 1;
  if v_slot_luntian_br_dec13 is null then
    insert into public.experience_slots (experience_id, slot_date, starts_at, ends_at, capacity, booked_count, is_open)
    values (v_exp_luntian_brunch, '2026-12-13', '10:30', '13:00', 12, 0, true) returning id into v_slot_luntian_br_dec13;
  end if;

  select id into v_slot_luntian_br_dec20 from public.experience_slots where experience_id = v_exp_luntian_brunch and slot_date = '2026-12-20' and starts_at = '10:30' limit 1;
  if v_slot_luntian_br_dec20 is null then
    insert into public.experience_slots (experience_id, slot_date, starts_at, ends_at, capacity, booked_count, is_open)
    values (v_exp_luntian_brunch, '2026-12-20', '10:30', '13:00', 12, 0, true) returning id into v_slot_luntian_br_dec20;
  end if;

  select id into v_slot_bukid_dec06 from public.experience_slots where experience_id = v_exp_bukid_bloom and slot_date = '2026-12-06' and starts_at = '09:00' limit 1;
  if v_slot_bukid_dec06 is null then
    insert into public.experience_slots (experience_id, slot_date, starts_at, ends_at, capacity, booked_count, is_open)
    values (v_exp_bukid_bloom, '2026-12-06', '09:00', '10:30', 16, 0, true) returning id into v_slot_bukid_dec06;
  end if;

  select id into v_slot_bukid_dec13 from public.experience_slots where experience_id = v_exp_bukid_bloom and slot_date = '2026-12-13' and starts_at = '09:00' limit 1;
  if v_slot_bukid_dec13 is null then
    insert into public.experience_slots (experience_id, slot_date, starts_at, ends_at, capacity, booked_count, is_open)
    values (v_exp_bukid_bloom, '2026-12-13', '09:00', '10:30', 16, 0, true) returning id into v_slot_bukid_dec13;
  end if;

  select id into v_slot_bukid_dec20 from public.experience_slots where experience_id = v_exp_bukid_bloom and slot_date = '2026-12-20' and starts_at = '09:00' limit 1;
  if v_slot_bukid_dec20 is null then
    insert into public.experience_slots (experience_id, slot_date, starts_at, ends_at, capacity, booked_count, is_open)
    values (v_exp_bukid_bloom, '2026-12-20', '09:00', '10:30', 16, 0, true) returning id into v_slot_bukid_dec20;
  end if;

  select id into v_slot_bukid_dye_dec07 from public.experience_slots where experience_id = v_exp_bukid_dyeing and slot_date = '2026-12-07' and starts_at = '13:30' limit 1;
  if v_slot_bukid_dye_dec07 is null then
    insert into public.experience_slots (experience_id, slot_date, starts_at, ends_at, capacity, booked_count, is_open)
    values (v_exp_bukid_dyeing, '2026-12-07', '13:30', '16:00', 12, 0, true) returning id into v_slot_bukid_dye_dec07;
  end if;

  select id into v_slot_bukid_dye_dec14 from public.experience_slots where experience_id = v_exp_bukid_dyeing and slot_date = '2026-12-14' and starts_at = '13:30' limit 1;
  if v_slot_bukid_dye_dec14 is null then
    insert into public.experience_slots (experience_id, slot_date, starts_at, ends_at, capacity, booked_count, is_open)
    values (v_exp_bukid_dyeing, '2026-12-14', '13:30', '16:00', 12, 0, true) returning id into v_slot_bukid_dye_dec14;
  end if;

  -- Historical Jul–Nov 2026 slots (is_open = false, capacity = 20)
  select id into v_slot_h_jul from public.experience_slots where experience_id = v_exp_hiraya_orchard and slot_date = '2026-07-18' and starts_at = '09:00' limit 1;
  if v_slot_h_jul is null then
    insert into public.experience_slots (experience_id, slot_date, starts_at, ends_at, capacity, booked_count, is_open)
    values (v_exp_hiraya_orchard, '2026-07-18', '09:00', '10:30', 20, 0, false) returning id into v_slot_h_jul;
  end if;

  select id into v_slot_h_aug from public.experience_slots where experience_id = v_exp_hiraya_tablea and slot_date = '2026-08-15' and starts_at = '13:30' limit 1;
  if v_slot_h_aug is null then
    insert into public.experience_slots (experience_id, slot_date, starts_at, ends_at, capacity, booked_count, is_open)
    values (v_exp_hiraya_tablea, '2026-08-15', '13:30', '15:30', 20, 0, false) returning id into v_slot_h_aug;
  end if;

  select id into v_slot_h_sep from public.experience_slots where experience_id = v_exp_hiraya_orchard and slot_date = '2026-09-19' and starts_at = '09:00' limit 1;
  if v_slot_h_sep is null then
    insert into public.experience_slots (experience_id, slot_date, starts_at, ends_at, capacity, booked_count, is_open)
    values (v_exp_hiraya_orchard, '2026-09-19', '09:00', '10:30', 20, 0, false) returning id into v_slot_h_sep;
  end if;

  select id into v_slot_h_oct from public.experience_slots where experience_id = v_exp_hiraya_orchard and slot_date = '2026-10-17' and starts_at = '09:00' limit 1;
  if v_slot_h_oct is null then
    insert into public.experience_slots (experience_id, slot_date, starts_at, ends_at, capacity, booked_count, is_open)
    values (v_exp_hiraya_orchard, '2026-10-17', '09:00', '10:30', 20, 0, false) returning id into v_slot_h_oct;
  end if;

  select id into v_slot_h_nov from public.experience_slots where experience_id = v_exp_hiraya_tablea and slot_date = '2026-11-14' and starts_at = '13:30' limit 1;
  if v_slot_h_nov is null then
    insert into public.experience_slots (experience_id, slot_date, starts_at, ends_at, capacity, booked_count, is_open)
    values (v_exp_hiraya_tablea, '2026-11-14', '13:30', '15:30', 20, 0, false) returning id into v_slot_h_nov;
  end if;

  select id into v_slot_l_jul from public.experience_slots where experience_id = v_exp_luntian_coffee and slot_date = '2026-07-25' and starts_at = '08:30' limit 1;
  if v_slot_l_jul is null then
    insert into public.experience_slots (experience_id, slot_date, starts_at, ends_at, capacity, booked_count, is_open)
    values (v_exp_luntian_coffee, '2026-07-25', '08:30', '10:30', 20, 0, false) returning id into v_slot_l_jul;
  end if;

  select id into v_slot_l_aug from public.experience_slots where experience_id = v_exp_luntian_brunch and slot_date = '2026-08-22' and starts_at = '10:30' limit 1;
  if v_slot_l_aug is null then
    insert into public.experience_slots (experience_id, slot_date, starts_at, ends_at, capacity, booked_count, is_open)
    values (v_exp_luntian_brunch, '2026-08-22', '10:30', '13:00', 20, 0, false) returning id into v_slot_l_aug;
  end if;

  select id into v_slot_l_sep from public.experience_slots where experience_id = v_exp_luntian_coffee and slot_date = '2026-09-26' and starts_at = '08:30' limit 1;
  if v_slot_l_sep is null then
    insert into public.experience_slots (experience_id, slot_date, starts_at, ends_at, capacity, booked_count, is_open)
    values (v_exp_luntian_coffee, '2026-09-26', '08:30', '10:30', 20, 0, false) returning id into v_slot_l_sep;
  end if;

  select id into v_slot_l_oct from public.experience_slots where experience_id = v_exp_luntian_brunch and slot_date = '2026-10-24' and starts_at = '10:30' limit 1;
  if v_slot_l_oct is null then
    insert into public.experience_slots (experience_id, slot_date, starts_at, ends_at, capacity, booked_count, is_open)
    values (v_exp_luntian_brunch, '2026-10-24', '10:30', '13:00', 20, 0, false) returning id into v_slot_l_oct;
  end if;

  select id into v_slot_l_nov from public.experience_slots where experience_id = v_exp_luntian_coffee and slot_date = '2026-11-21' and starts_at = '08:30' limit 1;
  if v_slot_l_nov is null then
    insert into public.experience_slots (experience_id, slot_date, starts_at, ends_at, capacity, booked_count, is_open)
    values (v_exp_luntian_coffee, '2026-11-21', '08:30', '10:30', 20, 0, false) returning id into v_slot_l_nov;
  end if;

  select id into v_slot_b_aug from public.experience_slots where experience_id = v_exp_bukid_bloom and slot_date = '2026-08-09' and starts_at = '09:00' limit 1;
  if v_slot_b_aug is null then
    insert into public.experience_slots (experience_id, slot_date, starts_at, ends_at, capacity, booked_count, is_open)
    values (v_exp_bukid_bloom, '2026-08-09', '09:00', '10:30', 20, 0, false) returning id into v_slot_b_aug;
  end if;

  select id into v_slot_b_sep from public.experience_slots where experience_id = v_exp_bukid_dyeing and slot_date = '2026-09-13' and starts_at = '13:30' limit 1;
  if v_slot_b_sep is null then
    insert into public.experience_slots (experience_id, slot_date, starts_at, ends_at, capacity, booked_count, is_open)
    values (v_exp_bukid_dyeing, '2026-09-13', '13:30', '16:00', 20, 0, false) returning id into v_slot_b_sep;
  end if;

  select id into v_slot_b_oct from public.experience_slots where experience_id = v_exp_bukid_bloom and slot_date = '2026-10-11' and starts_at = '09:00' limit 1;
  if v_slot_b_oct is null then
    insert into public.experience_slots (experience_id, slot_date, starts_at, ends_at, capacity, booked_count, is_open)
    values (v_exp_bukid_bloom, '2026-10-11', '09:00', '10:30', 20, 0, false) returning id into v_slot_b_oct;
  end if;

  select id into v_slot_b_nov from public.experience_slots where experience_id = v_exp_bukid_dyeing and slot_date = '2026-11-15' and starts_at = '13:30' limit 1;
  if v_slot_b_nov is null then
    insert into public.experience_slots (experience_id, slot_date, starts_at, ends_at, capacity, booked_count, is_open)
    values (v_exp_bukid_dyeing, '2026-11-15', '13:30', '16:00', 20, 0, false) returning id into v_slot_b_nov;
  end if;

  -- ---------------------------------------------------------------------------
  -- 7. Seed Multi-Month Bookings, Payments, Tickets & Reviews (Jul–Dec 2026)
  -- ---------------------------------------------------------------------------

  -- [A] Hiraya Jul 2026 (Completed, GCash) + 5-star review
  if not exists (select 1 from public.bookings where ref = 'AGV-DEF-2607-01') then
    insert into public.bookings (ref, tourist_id, farm_id, experience_id, slot_id, guest_first_name, guest_last_name, guest_email, guest_phone, guests, price_per_guest, booking_fee, total, payment_method, status, cancel_free_until, checked_in_at, created_at)
    values ('AGV-DEF-2607-01', v_guest_gabriel_id, v_hiraya_id, v_exp_hiraya_orchard, v_slot_h_jul, 'Gabriel', 'Mendoza', 'gabriel.m@gmail.com', '09182000005', 3, 650.00, 100.00, 2050.00, 'gcash', 'completed', '2026-07-16 09:00:00+08', '2026-07-18 08:50:00+08', '2026-07-10 10:15:00+08')
    returning id into v_booking_id;

    insert into public.payments (booking_id, provider, provider_ref, amount, status, paid_at)
    values (v_booking_id, 'gcash', 'GC-70112201', 2050.00, 'paid', '2026-07-10 10:16:00+08');

    insert into public.tickets (booking_id, code, issued_at, used_at)
    values (v_booking_id, 'TKT-AGV-DEF701', '2026-07-10 10:20:00+08', '2026-07-18 08:50:00+08')
    on conflict (code) do nothing;

    insert into public.reviews (booking_id, farm_id, tourist_id, rating, comment, created_at)
    values (v_booking_id, v_hiraya_id, v_guest_gabriel_id, 5, 'Crisp Lipa morning breeze, fragrant calamansi trees, and the freshest honey-citrus cooler after our orchard walk.', '2026-07-19 11:00:00+08')
    on conflict (booking_id) do nothing;
  end if;

  -- [B] Hiraya Aug 2026 (Completed, Maya) + 5-star review
  if not exists (select 1 from public.bookings where ref = 'AGV-DEF-2608-02') then
    insert into public.bookings (ref, tourist_id, farm_id, experience_id, slot_id, guest_first_name, guest_last_name, guest_email, guest_phone, guests, price_per_guest, booking_fee, total, payment_method, status, cancel_free_until, checked_in_at, created_at)
    values ('AGV-DEF-2608-02', v_guest_sofia_id, v_hiraya_id, v_exp_hiraya_tablea, v_slot_h_aug, 'Sofia', 'Castillo', 'sofia.c@gmail.com', '09182000006', 4, 850.00, 100.00, 3500.00, 'maya', 'completed', '2026-08-13 13:30:00+08', '2026-08-15 13:20:00+08', '2026-08-06 14:10:00+08')
    returning id into v_booking_id;

    insert into public.payments (booking_id, provider, provider_ref, amount, status, paid_at)
    values (v_booking_id, 'maya', 'MY-70112202', 3500.00, 'paid', '2026-08-06 14:11:00+08');

    insert into public.tickets (booking_id, code, issued_at, used_at)
    values (v_booking_id, 'TKT-AGV-DEF702', '2026-08-06 14:15:00+08', '2026-08-15 13:20:00+08')
    on conflict (code) do nothing;

    insert into public.reviews (booking_id, farm_id, tourist_id, rating, comment, created_at)
    values (v_booking_id, v_hiraya_id, v_guest_sofia_id, 5, 'Roasting heirloom cacao beans over wood fire and molding warm tablea with Maya was the highlight of our Batangas trip.', '2026-08-16 09:30:00+08')
    on conflict (booking_id) do nothing;
  end if;

  -- [C] Hiraya Sep 2026 (Completed, Cash paid at gate)
  if not exists (select 1 from public.bookings where ref = 'AGV-DEF-2609-03') then
    insert into public.bookings (ref, tourist_id, farm_id, experience_id, slot_id, guest_first_name, guest_last_name, guest_email, guest_phone, guests, price_per_guest, booking_fee, total, payment_method, status, cancel_free_until, checked_in_at, created_at)
    values ('AGV-DEF-2609-03', v_guest_rafael_id, v_hiraya_id, v_exp_hiraya_orchard, v_slot_h_sep, 'Rafael', 'Aquino', 'rafael.a@gmail.com', '09182000007', 2, 650.00, 100.00, 1400.00, 'cash', 'completed', '2026-09-17 09:00:00+08', '2026-09-19 08:55:00+08', '2026-09-12 09:40:00+08')
    returning id into v_booking_id;

    insert into public.payments (booking_id, provider, provider_ref, amount, status, paid_at)
    values (v_booking_id, 'cash', null, 1400.00, 'paid', '2026-09-19 08:55:00+08');

    insert into public.tickets (booking_id, code, issued_at, used_at)
    values (v_booking_id, 'TKT-AGV-DEF703', '2026-09-12 10:00:00+08', '2026-09-19 08:55:00+08')
    on conflict (code) do nothing;
  end if;

  -- [D] Hiraya Oct 2026 — COMPLETED PAST VISIT #1 for von.tourist.test@gmail.com + 5-star review
  if not exists (select 1 from public.bookings where ref = 'AGV-DEF-2610-04') then
    insert into public.bookings (ref, tourist_id, farm_id, experience_id, slot_id, guest_first_name, guest_last_name, guest_email, guest_phone, guests, price_per_guest, booking_fee, total, payment_method, status, cancel_free_until, checked_in_at, created_at)
    values ('AGV-DEF-2610-04', v_tourist_id, v_hiraya_id, v_exp_hiraya_orchard, v_slot_h_oct, v_tourist_first, v_tourist_last, v_tourist_email, v_tourist_phone, 3, 650.00, 100.00, 2050.00, 'gcash', 'completed', '2026-10-15 09:00:00+08', '2026-10-17 08:50:00+08', '2026-10-08 11:20:00+08')
    returning id into v_booking_id;

    insert into public.payments (booking_id, provider, provider_ref, amount, status, paid_at)
    values (v_booking_id, 'gcash', 'GC-70112204', 2050.00, 'paid', '2026-10-08 11:21:00+08');

    insert into public.tickets (booking_id, code, issued_at, used_at)
    values (v_booking_id, 'TKT-AGV-DEF704', '2026-10-08 11:25:00+08', '2026-10-17 08:50:00+08')
    on conflict (code) do nothing;

    insert into public.reviews (booking_id, farm_id, tourist_id, rating, comment, created_at)
    values (v_booking_id, v_hiraya_id, v_tourist_id, 5, 'Super smooth QR check-in at the gate and generous harvest baskets. Worth every minute of the drive to Lipa.', '2026-10-18 10:00:00+08')
    on conflict (booking_id) do nothing;
  end if;

  -- [E] Hiraya Nov 2026 — COMPLETED PAST VISIT #2 for von.tourist.test@gmail.com (unreviewed so tourist can write a live review)
  if not exists (select 1 from public.bookings where ref = 'AGV-DEF-2611-05') then
    insert into public.bookings (ref, tourist_id, farm_id, experience_id, slot_id, guest_first_name, guest_last_name, guest_email, guest_phone, guests, price_per_guest, booking_fee, total, payment_method, status, cancel_free_until, checked_in_at, created_at)
    values ('AGV-DEF-2611-05', v_tourist_id, v_hiraya_id, v_exp_hiraya_tablea, v_slot_h_nov, v_tourist_first, v_tourist_last, v_tourist_email, v_tourist_phone, 2, 850.00, 100.00, 1800.00, 'maya', 'completed', '2026-11-12 13:30:00+08', '2026-11-14 13:18:00+08', '2026-11-05 16:05:00+08')
    returning id into v_booking_id;

    insert into public.payments (booking_id, provider, provider_ref, amount, status, paid_at)
    values (v_booking_id, 'maya', 'MY-70112205', 1800.00, 'paid', '2026-11-05 16:06:00+08');

    insert into public.tickets (booking_id, code, issued_at, used_at)
    values (v_booking_id, 'TKT-AGV-DEF705', '2026-11-05 16:10:00+08', '2026-11-14 13:18:00+08')
    on conflict (code) do nothing;
  end if;

  -- [F] Luntian Grove Jul–Nov 2026 (Completed, mixed GCash/Maya/Cash) + 2 Reviews
  if not exists (select 1 from public.bookings where ref = 'AGV-DEF-2607-06') then
    insert into public.bookings (ref, tourist_id, farm_id, experience_id, slot_id, guest_first_name, guest_last_name, guest_email, guest_phone, guests, price_per_guest, booking_fee, total, payment_method, status, cancel_free_until, checked_in_at, created_at)
    values ('AGV-DEF-2607-06', v_guest_sofia_id, v_luntian_id, v_exp_luntian_coffee, v_slot_l_jul, 'Sofia', 'Castillo', 'sofia.c@gmail.com', '09182000006', 2, 720.00, 100.00, 1540.00, 'maya', 'completed', '2026-07-23 08:30:00+08', '2026-07-25 08:25:00+08', '2026-07-16 09:00:00+08')
    returning id into v_booking_id;

    insert into public.payments (booking_id, provider, provider_ref, amount, status, paid_at)
    values (v_booking_id, 'maya', 'MY-70112206', 1540.00, 'paid', '2026-07-16 09:01:00+08');

    insert into public.tickets (booking_id, code, issued_at, used_at)
    values (v_booking_id, 'TKT-AGV-DEF706', '2026-07-16 09:05:00+08', '2026-07-25 08:25:00+08')
    on conflict (code) do nothing;
  end if;

  if not exists (select 1 from public.bookings where ref = 'AGV-DEF-2608-07') then
    insert into public.bookings (ref, tourist_id, farm_id, experience_id, slot_id, guest_first_name, guest_last_name, guest_email, guest_phone, guests, price_per_guest, booking_fee, total, payment_method, status, cancel_free_until, checked_in_at, created_at)
    values ('AGV-DEF-2608-07', v_guest_gabriel_id, v_luntian_id, v_exp_luntian_brunch, v_slot_l_aug, 'Gabriel', 'Mendoza', 'gabriel.m@gmail.com', '09182000005', 4, 1150.00, 100.00, 4700.00, 'gcash', 'completed', '2026-08-20 10:30:00+08', '2026-08-22 10:20:00+08', '2026-08-14 15:00:00+08')
    returning id into v_booking_id;

    insert into public.payments (booking_id, provider, provider_ref, amount, status, paid_at)
    values (v_booking_id, 'gcash', 'GC-70112207', 4700.00, 'paid', '2026-08-14 15:01:00+08');

    insert into public.tickets (booking_id, code, issued_at, used_at)
    values (v_booking_id, 'TKT-AGV-DEF707', '2026-08-14 15:05:00+08', '2026-08-22 10:20:00+08')
    on conflict (code) do nothing;

    insert into public.reviews (booking_id, farm_id, tourist_id, rating, comment, created_at)
    values (v_booking_id, v_luntian_id, v_guest_gabriel_id, 5, 'Dining under Silang pines with heirloom greens and freshly brewed Barako coffee felt straight out of a postcard.', '2026-08-23 12:15:00+08')
    on conflict (booking_id) do nothing;
  end if;

  if not exists (select 1 from public.bookings where ref = 'AGV-DEF-2609-08') then
    insert into public.bookings (ref, tourist_id, farm_id, experience_id, slot_id, guest_first_name, guest_last_name, guest_email, guest_phone, guests, price_per_guest, booking_fee, total, payment_method, status, cancel_free_until, checked_in_at, created_at)
    values ('AGV-DEF-2609-08', v_guest_rafael_id, v_luntian_id, v_exp_luntian_coffee, v_slot_l_sep, 'Rafael', 'Aquino', 'rafael.a@gmail.com', '09182000007', 3, 720.00, 100.00, 2260.00, 'gcash', 'completed', '2026-09-24 08:30:00+08', '2026-09-26 08:25:00+08', '2026-09-18 11:30:00+08')
    returning id into v_booking_id;

    insert into public.payments (booking_id, provider, provider_ref, amount, status, paid_at)
    values (v_booking_id, 'gcash', 'GC-70112208', 2260.00, 'paid', '2026-09-18 11:31:00+08');

    insert into public.tickets (booking_id, code, issued_at, used_at)
    values (v_booking_id, 'TKT-AGV-DEF708', '2026-09-18 11:35:00+08', '2026-09-26 08:25:00+08')
    on conflict (code) do nothing;
  end if;

  if not exists (select 1 from public.bookings where ref = 'AGV-DEF-2610-09') then
    insert into public.bookings (ref, tourist_id, farm_id, experience_id, slot_id, guest_first_name, guest_last_name, guest_email, guest_phone, guests, price_per_guest, booking_fee, total, payment_method, status, cancel_free_until, checked_in_at, created_at)
    values ('AGV-DEF-2610-09', v_guest_sofia_id, v_luntian_id, v_exp_luntian_brunch, v_slot_l_oct, 'Sofia', 'Castillo', 'sofia.c@gmail.com', '09182000006', 2, 1150.00, 100.00, 2400.00, 'cash', 'completed', '2026-10-22 10:30:00+08', '2026-10-24 10:25:00+08', '2026-10-16 13:00:00+08')
    returning id into v_booking_id;

    insert into public.payments (booking_id, provider, provider_ref, amount, status, paid_at)
    values (v_booking_id, 'cash', null, 2400.00, 'paid', '2026-10-24 10:25:00+08');

    insert into public.tickets (booking_id, code, issued_at, used_at)
    values (v_booking_id, 'TKT-AGV-DEF709', '2026-10-16 13:10:00+08', '2026-10-24 10:25:00+08')
    on conflict (code) do nothing;

    insert into public.reviews (booking_id, farm_id, tourist_id, rating, comment, created_at)
    values (v_booking_id, v_luntian_id, v_guest_sofia_id, 5, 'Peaceful pine canopy, attentive growers, and rich coffee cupping. Easily one of Cavite''s best weekend escapes.', '2026-10-25 08:45:00+08')
    on conflict (booking_id) do nothing;
  end if;

  if not exists (select 1 from public.bookings where ref = 'AGV-DEF-2611-10') then
    insert into public.bookings (ref, tourist_id, farm_id, experience_id, slot_id, guest_first_name, guest_last_name, guest_email, guest_phone, guests, price_per_guest, booking_fee, total, payment_method, status, cancel_free_until, checked_in_at, created_at)
    values ('AGV-DEF-2611-10', v_guest_gabriel_id, v_luntian_id, v_exp_luntian_coffee, v_slot_l_nov, 'Gabriel', 'Mendoza', 'gabriel.m@gmail.com', '09182000005', 3, 720.00, 100.00, 2260.00, 'maya', 'completed', '2026-11-19 08:30:00+08', '2026-11-21 08:25:00+08', '2026-11-12 09:45:00+08')
    returning id into v_booking_id;

    insert into public.payments (booking_id, provider, provider_ref, amount, status, paid_at)
    values (v_booking_id, 'maya', 'MY-70112210', 2260.00, 'paid', '2026-11-12 09:46:00+08');

    insert into public.tickets (booking_id, code, issued_at, used_at)
    values (v_booking_id, 'TKT-AGV-DEF710', '2026-11-12 09:50:00+08', '2026-11-21 08:25:00+08')
    on conflict (code) do nothing;
  end if;

  -- [G] Bukid & Bloom Aug–Nov 2026 (Completed, mixed GCash/Maya/Cash) + 2 Reviews
  if not exists (select 1 from public.bookings where ref = 'AGV-DEF-2608-11') then
    insert into public.bookings (ref, tourist_id, farm_id, experience_id, slot_id, guest_first_name, guest_last_name, guest_email, guest_phone, guests, price_per_guest, booking_fee, total, payment_method, status, cancel_free_until, checked_in_at, created_at)
    values ('AGV-DEF-2608-11', v_guest_rafael_id, v_bukid_id, v_exp_bukid_bloom, v_slot_b_aug, 'Rafael', 'Aquino', 'rafael.a@gmail.com', '09182000007', 3, 580.00, 100.00, 1840.00, 'gcash', 'completed', '2026-08-07 09:00:00+08', '2026-08-09 08:50:00+08', '2026-08-01 10:20:00+08')
    returning id into v_booking_id;

    insert into public.payments (booking_id, provider, provider_ref, amount, status, paid_at)
    values (v_booking_id, 'gcash', 'GC-70112211', 1840.00, 'paid', '2026-08-01 10:21:00+08');

    insert into public.tickets (booking_id, code, issued_at, used_at)
    values (v_booking_id, 'TKT-AGV-DEF711', '2026-08-01 10:25:00+08', '2026-08-09 08:50:00+08')
    on conflict (code) do nothing;

    insert into public.reviews (booking_id, farm_id, tourist_id, rating, comment, created_at)
    values (v_booking_id, v_bukid_id, v_guest_rafael_id, 5, 'Harvesting edible blue ternate blooms with Mount Makiling in the backdrop was magical. The herbal tea blending is a must-try.', '2026-08-10 09:10:00+08')
    on conflict (booking_id) do nothing;
  end if;

  if not exists (select 1 from public.bookings where ref = 'AGV-DEF-2609-12') then
    insert into public.bookings (ref, tourist_id, farm_id, experience_id, slot_id, guest_first_name, guest_last_name, guest_email, guest_phone, guests, price_per_guest, booking_fee, total, payment_method, status, cancel_free_until, checked_in_at, created_at)
    values ('AGV-DEF-2609-12', v_guest_sofia_id, v_bukid_id, v_exp_bukid_dyeing, v_slot_b_sep, 'Sofia', 'Castillo', 'sofia.c@gmail.com', '09182000006', 4, 920.00, 100.00, 3780.00, 'cash', 'completed', '2026-09-11 13:30:00+08', '2026-09-13 13:20:00+08', '2026-09-05 14:30:00+08')
    returning id into v_booking_id;

    insert into public.payments (booking_id, provider, provider_ref, amount, status, paid_at)
    values (v_booking_id, 'cash', null, 3780.00, 'paid', '2026-09-13 13:20:00+08');

    insert into public.tickets (booking_id, code, issued_at, used_at)
    values (v_booking_id, 'TKT-AGV-DEF712', '2026-09-05 14:35:00+08', '2026-09-13 13:20:00+08')
    on conflict (code) do nothing;
  end if;

  if not exists (select 1 from public.bookings where ref = 'AGV-DEF-2610-13') then
    insert into public.bookings (ref, tourist_id, farm_id, experience_id, slot_id, guest_first_name, guest_last_name, guest_email, guest_phone, guests, price_per_guest, booking_fee, total, payment_method, status, cancel_free_until, checked_in_at, created_at)
    values ('AGV-DEF-2610-13', v_guest_gabriel_id, v_bukid_id, v_exp_bukid_bloom, v_slot_b_oct, 'Gabriel', 'Mendoza', 'gabriel.m@gmail.com', '09182000005', 2, 580.00, 100.00, 1260.00, 'maya', 'completed', '2026-10-09 09:00:00+08', '2026-10-11 08:52:00+08', '2026-10-02 10:15:00+08')
    returning id into v_booking_id;

    insert into public.payments (booking_id, provider, provider_ref, amount, status, paid_at)
    values (v_booking_id, 'maya', 'MY-70112213', 1260.00, 'paid', '2026-10-02 10:16:00+08');

    insert into public.tickets (booking_id, code, issued_at, used_at)
    values (v_booking_id, 'TKT-AGV-DEF713', '2026-10-02 10:20:00+08', '2026-10-11 08:52:00+08')
    on conflict (code) do nothing;

    insert into public.reviews (booking_id, farm_id, tourist_id, rating, comment, created_at)
    values (v_booking_id, v_bukid_id, v_guest_gabriel_id, 4, 'Lovely terraced gardens and super informative guides. Morning tea on the deck overlooking Laguna hills was so relaxing.', '2026-10-12 15:00:00+08')
    on conflict (booking_id) do nothing;
  end if;

  if not exists (select 1 from public.bookings where ref = 'AGV-DEF-2611-14') then
    insert into public.bookings (ref, tourist_id, farm_id, experience_id, slot_id, guest_first_name, guest_last_name, guest_email, guest_phone, guests, price_per_guest, booking_fee, total, payment_method, status, cancel_free_until, checked_in_at, created_at)
    values ('AGV-DEF-2611-14', v_guest_rafael_id, v_bukid_id, v_exp_bukid_dyeing, v_slot_b_nov, 'Rafael', 'Aquino', 'rafael.a@gmail.com', '09182000007', 3, 920.00, 100.00, 2860.00, 'gcash', 'completed', '2026-11-13 13:30:00+08', '2026-11-15 13:20:00+08', '2026-11-08 11:00:00+08')
    returning id into v_booking_id;

    insert into public.payments (booking_id, provider, provider_ref, amount, status, paid_at)
    values (v_booking_id, 'gcash', 'GC-70112214', 2860.00, 'paid', '2026-11-08 11:01:00+08');

    insert into public.tickets (booking_id, code, issued_at, used_at)
    values (v_booking_id, 'TKT-AGV-DEF714', '2026-11-08 11:05:00+08', '2026-11-15 13:20:00+08')
    on conflict (code) do nothing;
  end if;

  -- ---------------------------------------------------------------------------
  -- [H] Confirmed Upcoming Dec 2026 Bookings + Valid QR Passes for von.tourist.test@gmail.com
  -- ---------------------------------------------------------------------------
  -- Pass #1 (Hiraya Family Farm — Dec 12, GCash paid -> scannable in Maya's /owner/qr-checkin)
  if not exists (select 1 from public.bookings where ref = 'AGV-261212-101') then
    insert into public.bookings (ref, tourist_id, farm_id, experience_id, slot_id, guest_first_name, guest_last_name, guest_email, guest_phone, guests, price_per_guest, booking_fee, total, payment_method, status, cancel_free_until, created_at)
    values ('AGV-261212-101', v_tourist_id, v_hiraya_id, v_exp_hiraya_orchard, v_slot_hiraya_dec12, v_tourist_first, v_tourist_last, v_tourist_email, v_tourist_phone, 2, 650.00, 100.00, 1400.00, 'gcash', 'confirmed', '2026-12-10 09:00:00+08', now() - interval '2 days')
    returning id into v_booking_id;

    insert into public.payments (booking_id, provider, provider_ref, amount, status, paid_at)
    values (v_booking_id, 'gcash', 'GC-2612101', 1400.00, 'paid', now() - interval '2 days');

    insert into public.tickets (booking_id, code, issued_at, used_at)
    values (v_booking_id, 'TKT-AGV-DEF101', now() - interval '2 days', null)
    on conflict (code) do nothing;
  end if;

  -- Pass #2 (Hiraya Family Farm — Dec 20, Cash Pay at the farm)
  if not exists (select 1 from public.bookings where ref = 'AGV-261220-102') then
    insert into public.bookings (ref, tourist_id, farm_id, experience_id, slot_id, guest_first_name, guest_last_name, guest_email, guest_phone, guests, price_per_guest, booking_fee, total, payment_method, status, cancel_free_until, created_at)
    values ('AGV-261220-102', v_tourist_id, v_hiraya_id, v_exp_hiraya_tablea, v_slot_hiraya_tab_dec20, v_tourist_first, v_tourist_last, v_tourist_email, v_tourist_phone, 2, 850.00, 100.00, 1800.00, 'cash', 'confirmed', '2026-12-18 13:30:00+08', now() - interval '1 day')
    returning id into v_booking_id;

    insert into public.payments (booking_id, provider, provider_ref, amount, status, paid_at)
    values (v_booking_id, 'cash', null, 1800.00, 'pending', null);

    insert into public.tickets (booking_id, code, issued_at, used_at)
    values (v_booking_id, 'TKT-AGV-DEF102', now() - interval '1 day', null)
    on conflict (code) do nothing;
  end if;

  -- Pass #3 (Luntian Grove — Dec 12, Maya paid)
  if not exists (select 1 from public.bookings where ref = 'AGV-261212-103') then
    insert into public.bookings (ref, tourist_id, farm_id, experience_id, slot_id, guest_first_name, guest_last_name, guest_email, guest_phone, guests, price_per_guest, booking_fee, total, payment_method, status, cancel_free_until, created_at)
    values ('AGV-261212-103', v_tourist_id, v_luntian_id, v_exp_luntian_coffee, v_slot_luntian_dec12, v_tourist_first, v_tourist_last, v_tourist_email, v_tourist_phone, 2, 720.00, 100.00, 1540.00, 'maya', 'confirmed', '2026-12-10 08:30:00+08', now() - interval '18 hours')
    returning id into v_booking_id;

    insert into public.payments (booking_id, provider, provider_ref, amount, status, paid_at)
    values (v_booking_id, 'maya', 'MY-2612103', 1540.00, 'paid', now() - interval '18 hours');

    insert into public.tickets (booking_id, code, issued_at, used_at)
    values (v_booking_id, 'TKT-AGV-DEF103', now() - interval '18 hours', null)
    on conflict (code) do nothing;
  end if;

  -- Pass #4 (Bukid & Bloom — Dec 13, GCash paid)
  if not exists (select 1 from public.bookings where ref = 'AGV-261213-104') then
    insert into public.bookings (ref, tourist_id, farm_id, experience_id, slot_id, guest_first_name, guest_last_name, guest_email, guest_phone, guests, price_per_guest, booking_fee, total, payment_method, status, cancel_free_until, created_at)
    values ('AGV-261213-104', v_tourist_id, v_bukid_id, v_exp_bukid_bloom, v_slot_bukid_dec13, v_tourist_first, v_tourist_last, v_tourist_email, v_tourist_phone, 2, 580.00, 100.00, 1260.00, 'gcash', 'confirmed', '2026-12-11 09:00:00+08', now() - interval '8 hours')
    returning id into v_booking_id;

    insert into public.payments (booking_id, provider, provider_ref, amount, status, paid_at)
    values (v_booking_id, 'gcash', 'GC-2612104', 1260.00, 'paid', now() - interval '8 hours');

    insert into public.tickets (booking_id, code, issued_at, used_at)
    values (v_booking_id, 'TKT-AGV-DEF104', now() - interval '8 hours', null)
    on conflict (code) do nothing;
  end if;

  -- Pending owner bookings in Dec 2026 for Owner Bookings queue demo
  if not exists (select 1 from public.bookings where ref = 'AGV-261219-105') then
    insert into public.bookings (ref, tourist_id, farm_id, experience_id, slot_id, guest_first_name, guest_last_name, guest_email, guest_phone, guests, price_per_guest, booking_fee, total, payment_method, status, cancel_free_until, created_at)
    values ('AGV-261219-105', v_guest_gabriel_id, v_hiraya_id, v_exp_hiraya_orchard, v_slot_hiraya_dec19, 'Gabriel', 'Mendoza', 'gabriel.m@gmail.com', '09182000005', 3, 650.00, 100.00, 2050.00, 'gcash', 'pending', '2026-12-17 09:00:00+08', now() - interval '4 hours')
    returning id into v_booking_id;

    insert into public.payments (booking_id, provider, provider_ref, amount, status, paid_at)
    values (v_booking_id, 'gcash', 'GC-2612105', 2050.00, 'paid', now() - interval '4 hours');
  end if;

  if not exists (select 1 from public.bookings where ref = 'AGV-261214-106') then
    insert into public.bookings (ref, tourist_id, farm_id, experience_id, slot_id, guest_first_name, guest_last_name, guest_email, guest_phone, guests, price_per_guest, booking_fee, total, payment_method, status, cancel_free_until, created_at)
    values ('AGV-261214-106', v_guest_sofia_id, v_bukid_id, v_exp_bukid_dyeing, v_slot_bukid_dye_dec14, 'Sofia', 'Castillo', 'sofia.c@gmail.com', '09182000006', 2, 920.00, 100.00, 1940.00, 'cash', 'pending', '2026-12-12 13:30:00+08', now() - interval '2 hours')
    returning id into v_booking_id;

    insert into public.payments (booking_id, provider, provider_ref, amount, status, paid_at)
    values (v_booking_id, 'cash', null, 1940.00, 'pending', null);
  end if;
end $$;

-- Verification summary output (visible immediately in Supabase SQL Editor)
select
  (select count(*) from public.farms where status = 'approved') as approved_farms,
  (select count(*) from public.farms where status = 'pending') as pending_farm_approvals,
  (select count(*) from public.experiences where status = 'published') as published_experiences,
  (select count(*) from public.experience_slots where is_open = true and slot_date >= '2026-12-05' and booked_count < capacity) as upcoming_open_slots,
  (select count(*) from public.bookings) as total_bookings,
  (select count(*) from public.tickets where used_at is null) as active_qr_passes,
  (select count(*) from public.reviews) as verified_reviews;
