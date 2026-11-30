create extension if not exists "pgcrypto";

create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  first_name text not null,
  last_name text not null,
  email text unique not null,
  phone text,
  role text not null check (role in ('tourist', 'owner', 'admin')),
  status text not null default 'active' check (status in ('active', 'pending', 'suspended')),
  created_at timestamptz not null default now()
);

create table public.farms (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.accounts(id),
  name text not null,
  intro text not null,
  city text not null,
  province text not null check (province in ('Batangas', 'Cavite', 'Laguna')),
  address text not null,
  pin text,
  main_photo_url text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'documents_missing', 'visit_due', 'suspended')),
  rejection_note text,
  approved_at timestamptz,
  approved_by uuid references public.accounts(id),
  created_at timestamptz not null default now()
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  name text unique not null,
  is_archived boolean not null default false
);

create table public.experiences (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references public.farms(id),
  category_id uuid not null references public.categories(id),
  name text not null,
  description text,
  duration_minutes int not null,
  price_per_guest numeric(10,2) not null,
  max_guests int not null,
  photo_url text,
  status text not null default 'draft' check (status in ('published', 'draft'))
);

create table public.experience_slots (
  id uuid primary key default gen_random_uuid(),
  experience_id uuid not null references public.experiences(id),
  slot_date date not null,
  starts_at time not null,
  ends_at time not null,
  capacity int not null,
  booked_count int not null default 0 check (booked_count >= 0 and booked_count <= capacity),
  is_open boolean not null default true
);

create table public.opening_days (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references public.farms(id),
  weekday int not null check (weekday between 0 and 6),
  opens_at time,
  closes_at time,
  is_closed boolean not null default false
);

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  ref text unique not null,
  tourist_id uuid references public.accounts(id),
  farm_id uuid not null references public.farms(id),
  experience_id uuid not null references public.experiences(id),
  slot_id uuid not null references public.experience_slots(id),
  guest_first_name text not null,
  guest_last_name text not null,
  guest_email text not null,
  guest_phone text not null,
  guests int not null check (guests > 0),
  price_per_guest numeric(10,2) not null,
  booking_fee numeric(10,2) not null default 100.00,
  total numeric(10,2) not null,
  payment_method text not null check (payment_method in ('gcash', 'maya', 'cash')),
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'completed', 'cancelled', 'declined')),
  cancellation_reason text,
  cancel_free_until timestamptz not null,
  checked_in_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id),
  provider text not null check (provider in ('gcash', 'maya', 'cash')),
  provider_ref text,
  amount numeric(10,2) not null,
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed', 'refunded')),
  paid_at timestamptz
);

create table public.tickets (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid unique not null references public.bookings(id),
  code text unique not null,
  issued_at timestamptz not null default now(),
  used_at timestamptz
);
