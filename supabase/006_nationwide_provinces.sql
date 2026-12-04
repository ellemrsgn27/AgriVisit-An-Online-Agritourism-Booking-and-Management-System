-- Allow farm listings across all 82 Philippine provinces and Metro Manila
alter table public.farms
  drop constraint if exists farms_province_check;
