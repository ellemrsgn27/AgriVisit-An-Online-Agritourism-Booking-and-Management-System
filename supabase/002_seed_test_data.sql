-- 002_seed_test_data.sql
-- Legacy standalone schema fixture data (public.accounts rows without paired auth.users entries).
-- NOTE: For realistic end-to-end testing and defense demos with working login credentials,
-- use `supabase/seed_defense_demo.sql` for auth-paired seeding instead.

insert into public.accounts (id, first_name, last_name, email, phone, role, status) values
  ('11111111-1111-4111-8111-111111111101', 'Clara', 'Reyes', 'admin@agrivisit.ph', '09171000001', 'admin', 'active'),
  ('11111111-1111-4111-8111-111111111102', 'Maya', 'Santos', 'maya@hirayafarm.ph', '09171000002', 'owner', 'active'),
  ('11111111-1111-4111-8111-111111111103', 'Mateo', 'Villanueva', 'mateo@luntiangrove.ph', '09171000003', 'owner', 'active'),
  ('11111111-1111-4111-8111-111111111104', 'Elena', 'Soriano', 'elena@bukidbloom.ph', '09171000004', 'owner', 'active'),
  ('11111111-1111-4111-8111-111111111105', 'Gabriel', 'Mendoza', 'gabriel.m@gmail.com', '09182000005', 'tourist', 'active'),
  ('11111111-1111-4111-8111-111111111106', 'Sofia', 'Castillo', 'sofia.c@gmail.com', '09182000006', 'tourist', 'active'),
  ('11111111-1111-4111-8111-111111111107', 'Rafael', 'Aquino', 'rafael.a@gmail.com', '09182000007', 'tourist', 'active');

insert into public.categories (id, name, is_archived) values
  ('22222222-2222-4222-8222-222222222201', 'Farm tours', false),
  ('22222222-2222-4222-8222-222222222202', 'Fruit picking', false),
  ('22222222-2222-4222-8222-222222222203', 'Workshops', false),
  ('22222222-2222-4222-8222-222222222204', 'Farm-to-table', false);

insert into public.farms (id, owner_id, name, intro, city, province, address, pin, main_photo_url, status, approved_at, approved_by) values
  ('33333333-3333-4333-8333-333333333301', '11111111-1111-4111-8111-111111111102', 'Hiraya Family Farm', 'Family-run calamansi orchard and heritage cacao garden nestled in the cool uplands of Lipa.', 'Lipa, Batangas', 'Batangas', 'Sitio Maligaya, Brgy. Talisay, Lipa City', '13.9411° N, 121.1639° E', 'https://images.unsplash.com/photo-1795286822112-a17385ad8871?auto=format&fit=crop&w=1200&q=80', 'approved', now() - interval '30 days', '11111111-1111-4111-8111-111111111101'),
  ('33333333-3333-4333-8333-333333333302', '11111111-1111-4111-8111-111111111103', 'Luntian Grove', 'Highland specialty coffee estate and mist-covered pine sanctuary overlooking Taal Ridge.', 'Silang, Cavite', 'Cavite', 'Purok 4, Brgy. Bucal, Silang', '14.2306° N, 120.9744° E', 'https://images.unsplash.com/photo-1762686852371-763b689910b2?auto=format&fit=crop&w=1200&q=80', 'approved', now() - interval '22 days', '11111111-1111-4111-8111-111111111101'),
  ('33333333-3333-4333-8333-333333333303', '11111111-1111-4111-8111-111111111104', 'Bukid & Bloom', 'Organic edible flower terraces and lakeside herb kitchen at the foothills of Mount Makiling.', 'Los Baños, Laguna', 'Laguna', 'Km. 63, Brgy. Putho-Tuntungin, Los Baños', '14.1658° N, 121.2414° E', 'https://images.unsplash.com/photo-1696777654525-4d7329e4cc17?auto=format&fit=crop&w=1200&q=80', 'approved', now() - interval '15 days', '11111111-1111-4111-8111-111111111101');

insert into public.opening_days (farm_id, weekday, opens_at, closes_at, is_closed) values
  ('33333333-3333-4333-8333-333333333301', 0, '08:00', '17:00', false),
  ('33333333-3333-4333-8333-333333333301', 1, null, null, true),
  ('33333333-3333-4333-8333-333333333301', 5, '08:00', '17:00', false),
  ('33333333-3333-4333-8333-333333333301', 6, '08:00', '17:00', false),
  ('33333333-3333-4333-8333-333333333302', 0, '07:30', '16:30', false),
  ('33333333-3333-4333-8333-333333333302', 6, '07:30', '16:30', false),
  ('33333333-3333-4333-8333-333333333303', 0, '08:30', '17:00', false),
  ('33333333-3333-4333-8333-333333333303', 6, '08:30', '17:00', false);

insert into public.experiences (id, farm_id, category_id, name, description, duration_minutes, price_per_guest, max_guests, photo_url, status) values
  ('44444444-4444-4444-8444-444444444401', '33333333-3333-4333-8333-333333333301', '22222222-2222-4222-8222-222222222202', 'Orchard walk & calamansi picking', 'Guided morning walk through heirloom citrus groves with a 2kg harvest basket and fresh honey-calamansi refresher.', 90, 650.00, 15, 'https://images.unsplash.com/photo-1710425923077-1a7120a69eaa?auto=format&fit=crop&w=1200&q=80', 'published'),
  ('44444444-4444-4444-8444-444444444402', '33333333-3333-4333-8333-333333333301', '22222222-2222-4222-8222-222222222203', 'Tablea roasting & cacao craft', 'Roast, crack, and stone-grind Batangas criollo cacao beans into traditional tablea discs to take home.', 120, 850.00, 12, 'https://images.unsplash.com/photo-1781453641893-e1f7e08f152a?auto=format&fit=crop&w=1200&q=80', 'published'),
  ('44444444-4444-4444-8444-444444444403', '33333333-3333-4333-8333-333333333302', '22222222-2222-4222-8222-222222222201', 'Barako shade-grown coffee trail', 'Walk under towering madre de cacao trees to learn selective cherry harvesting, wet-milling, and pour-over cupping.', 120, 720.00, 14, 'https://images.unsplash.com/photo-1746623691149-daeff6c67335?auto=format&fit=crop&w=1200&q=80', 'published'),
  ('44444444-4444-4444-8444-444444444404', '33333333-3333-4333-8333-333333333302', '22222222-2222-4222-8222-222222222204', 'Highland harvest brunch table', 'Four-course seasonal brunch harvested at dawn and served outdoors beneath the Silang pine canopy.', 150, 1150.00, 10, 'https://images.unsplash.com/photo-1758810742561-9d8732eeecd9?auto=format&fit=crop&w=1200&q=80', 'published'),
  ('44444444-4444-4444-8444-444444444405', '33333333-3333-4333-8333-333333333303', '22222222-2222-4222-8222-222222222202', 'Edible bloom & herb foraging', 'Snip butterfly pea, nasturtium, and culinary herbs along terraced beds followed by botanical tea blending.', 90, 580.00, 16, 'https://images.unsplash.com/photo-1784800973189-f5007969c947?auto=format&fit=crop&w=1200&q=80', 'published'),
  ('44444444-4444-4444-8444-444444444406', '33333333-3333-4333-8333-333333333303', '22222222-2222-4222-8222-222222222203', 'Natural botanical dyeing workshop', 'Extract indigo and marigold pigments from farm-grown flora to dye a raw organic cotton tote bag.', 150, 920.00, 10, 'https://images.unsplash.com/photo-1685540466252-8c21e7c37624?auto=format&fit=crop&w=1200&q=80', 'draft');

insert into public.experience_slots (id, experience_id, slot_date, starts_at, ends_at, capacity, booked_count, is_open) values
  ('55555555-5555-4555-8555-555555555501', '44444444-4444-4444-8444-444444444401', '2026-12-05', '09:00', '10:30', 15, 7, true),
  ('55555555-5555-4555-8555-555555555502', '44444444-4444-4444-8444-444444444401', '2026-12-06', '09:00', '10:30', 15, 2, true),
  ('55555555-5555-4555-8555-555555555503', '44444444-4444-4444-8444-444444444402', '2026-12-05', '13:30', '15:30', 12, 4, true),
  ('55555555-5555-4555-8555-555555555504', '44444444-4444-4444-8444-444444444403', '2026-12-06', '08:30', '10:30', 14, 5, true),
  ('55555555-5555-4555-8555-555555555505', '44444444-4444-4444-8444-444444444404', '2026-12-12', '10:30', '13:00', 10, 3, true),
  ('55555555-5555-4555-8555-555555555506', '44444444-4444-4444-8444-444444444405', '2026-12-13', '09:00', '10:30', 16, 4, true);

insert into public.bookings (id, ref, tourist_id, farm_id, experience_id, slot_id, guest_first_name, guest_last_name, guest_email, guest_phone, guests, price_per_guest, booking_fee, total, payment_method, status, cancellation_reason, cancel_free_until, checked_in_at) values
  ('66666666-6666-4666-8666-666666666601', 'AGV-261205-001', '11111111-1111-4111-8111-111111111105', '33333333-3333-4333-8333-333333333301', '44444444-4444-4444-8444-444444444401', '55555555-5555-4555-8555-555555555501', 'Gabriel', 'Mendoza', 'gabriel.m@gmail.com', '09182000005', 4, 650.00, 100.00, 2700.00, 'gcash', 'confirmed', null, '2026-12-03 09:00:00+08', null),
  ('66666666-6666-4666-8666-666666666602', 'AGV-261205-002', '11111111-1111-4111-8111-111111111106', '33333333-3333-4333-8333-333333333301', '44444444-4444-4444-8444-444444444401', '55555555-5555-4555-8555-555555555501', 'Sofia', 'Castillo', 'sofia.c@gmail.com', '09182000006', 3, 650.00, 100.00, 2050.00, 'maya', 'confirmed', null, '2026-12-03 09:00:00+08', null),
  ('66666666-6666-4666-8666-666666666603', 'AGV-261206-003', '11111111-1111-4111-8111-111111111107', '33333333-3333-4333-8333-333333333301', '44444444-4444-4444-8444-444444444401', '55555555-5555-4555-8555-555555555502', 'Rafael', 'Aquino', 'rafael.a@gmail.com', '09182000007', 2, 650.00, 100.00, 1400.00, 'cash', 'pending', null, '2026-12-04 09:00:00+08', null),
  ('66666666-6666-4666-8666-666666666604', 'AGV-261205-004', '11111111-1111-4111-8111-111111111105', '33333333-3333-4333-8333-333333333301', '44444444-4444-4444-8444-444444444402', '55555555-5555-4555-8555-555555555503', 'Gabriel', 'Mendoza', 'gabriel.m@gmail.com', '09182000005', 4, 850.00, 100.00, 3500.00, 'gcash', 'confirmed', null, '2026-12-03 13:30:00+08', null),
  ('66666666-6666-4666-8666-666666666605', 'AGV-261122-005', '11111111-1111-4111-8111-111111111106', '33333333-3333-4333-8333-333333333301', '44444444-4444-4444-8444-444444444401', '55555555-5555-4555-8555-555555555501', 'Sofia', 'Castillo', 'sofia.c@gmail.com', '09182000006', 2, 650.00, 100.00, 1400.00, 'gcash', 'completed', null, '2026-11-20 09:00:00+08', '2026-11-22 08:52:00+08'),
  ('66666666-6666-4666-8666-666666666606', 'AGV-261123-006', null, '33333333-3333-4333-8333-333333333301', '44444444-4444-4444-8444-444444444402', '55555555-5555-4555-8555-555555555503', 'Camille', 'Bautista', 'camille.b@gmail.com', '09193000008', 2, 850.00, 100.00, 1800.00, 'maya', 'cancelled', 'Change of family travel schedule', '2026-11-21 13:30:00+08', null),
  ('66666666-6666-4666-8666-666666666607', 'AGV-261206-007', '11111111-1111-4111-8111-111111111107', '33333333-3333-4333-8333-333333333302', '44444444-4444-4444-8444-444444444403', '55555555-5555-4555-8555-555555555504', 'Rafael', 'Aquino', 'rafael.a@gmail.com', '09182000007', 5, 720.00, 100.00, 3700.00, 'gcash', 'confirmed', null, '2026-12-04 08:30:00+08', null),
  ('66666666-6666-4666-8666-666666666608', 'AGV-261212-008', '11111111-1111-4111-8111-111111111105', '33333333-3333-4333-8333-333333333302', '44444444-4444-4444-8444-444444444404', '55555555-5555-4555-8555-555555555505', 'Gabriel', 'Mendoza', 'gabriel.m@gmail.com', '09182000005', 3, 1150.00, 100.00, 3550.00, 'maya', 'confirmed', null, '2026-12-10 10:30:00+08', null),
  ('66666666-6666-4666-8666-666666666609', 'AGV-261213-009', '11111111-1111-4111-8111-111111111106', '33333333-3333-4333-8333-333333333303', '44444444-4444-4444-8444-444444444405', '55555555-5555-4555-8555-555555555506', 'Sofia', 'Castillo', 'sofia.c@gmail.com', '09182000006', 4, 580.00, 100.00, 2420.00, 'gcash', 'confirmed', null, '2026-12-11 09:00:00+08', null),
  ('66666666-6666-4666-8666-666666666610', 'AGV-261129-010', null, '33333333-3333-4333-8333-333333333303', '44444444-4444-4444-8444-444444444405', '55555555-5555-4555-8555-555555555506', 'Paolo', 'Navarro', 'paolo.n@gmail.com', '09194000009', 6, 580.00, 100.00, 3580.00, 'cash', 'declined', 'Requested private group buyout outside regular slot', '2026-11-27 09:00:00+08', null);

insert into public.payments (booking_id, provider, provider_ref, amount, status, paid_at) values
  ('66666666-6666-4666-8666-666666666601', 'gcash', 'GC-98412031', 2700.00, 'paid', now() - interval '2 days'),
  ('66666666-6666-4666-8666-666666666602', 'maya', 'MY-77319044', 2050.00, 'paid', now() - interval '1 day'),
  ('66666666-6666-4666-8666-666666666603', 'cash', null, 1400.00, 'pending', null),
  ('66666666-6666-4666-8666-666666666604', 'gcash', 'GC-98412988', 3500.00, 'paid', now() - interval '1 day'),
  ('66666666-6666-4666-8666-666666666605', 'gcash', 'GC-98110422', 1400.00, 'paid', '2026-11-19 14:20:00+08'),
  ('66666666-6666-4666-8666-666666666606', 'maya', 'MY-77100912', 1800.00, 'refunded', '2026-11-20 10:15:00+08'),
  ('66666666-6666-4666-8666-666666666607', 'gcash', 'GC-98500112', 3700.00, 'paid', now() - interval '12 hours'),
  ('66666666-6666-4666-8666-666666666608', 'maya', 'MY-77451209', 3550.00, 'paid', now() - interval '6 hours'),
  ('66666666-6666-4666-8666-666666666609', 'gcash', 'GC-98501990', 2420.00, 'paid', now() - interval '3 hours'),
  ('66666666-6666-4666-8666-666666666610', 'cash', null, 3580.00, 'failed', null);

insert into public.tickets (booking_id, code, issued_at, used_at) values
  ('66666666-6666-4666-8666-666666666601', 'TKT-AGV-8F3K92A1', now() - interval '2 days', null),
  ('66666666-6666-4666-8666-666666666602', 'TKT-AGV-4M7P10X9', now() - interval '1 day', null),
  ('66666666-6666-4666-8666-666666666604', 'TKT-AGV-9Q2W65L3', now() - interval '1 day', null),
  ('66666666-6666-4666-8666-666666666605', 'TKT-AGV-1Z8R44C6', '2026-11-19 14:21:00+08', '2026-11-22 08:52:00+08'),
  ('66666666-6666-4666-8666-666666666607', 'TKT-AGV-6V5N31H8', now() - interval '12 hours', null),
  ('66666666-6666-4666-8666-666666666608', 'TKT-AGV-2D9J74K5', now() - interval '6 hours', null),
  ('66666666-6666-4666-8666-666666666609', 'TKT-AGV-7B4T88Y2', now() - interval '3 hours', null);
