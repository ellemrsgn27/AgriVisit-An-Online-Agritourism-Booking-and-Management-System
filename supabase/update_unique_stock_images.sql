-- =============================================================================
-- AgriVisit: Assign Unique, Agritourism-Appropriate Stock Image URLs
-- =============================================================================
-- Safe & idempotent: updates existing farms (public.farms.main_photo_url) and
-- experiences (public.experiences.photo_url) so no two farms or experiences
-- share duplicate placeholder paths (/images/story/..., /AgriVisit.jpg).
-- =============================================================================

begin;

-- 1. Update Farms (public.farms.main_photo_url)
update public.farms
set main_photo_url = 'https://images.unsplash.com/photo-1795286822112-a17385ad8871?auto=format&fit=crop&w=1200&q=80'
where id = '33333333-3333-4333-8333-333333333301'
   or lower(name) = 'hiraya family farm';

update public.farms
set main_photo_url = 'https://images.unsplash.com/photo-1762686852371-763b689910b2?auto=format&fit=crop&w=1200&q=80'
where id = '33333333-3333-4333-8333-333333333302'
   or lower(name) = 'luntian grove';

update public.farms
set main_photo_url = 'https://images.unsplash.com/photo-1696777654525-4d7329e4cc17?auto=format&fit=crop&w=1200&q=80'
where id = '33333333-3333-4333-8333-333333333303'
   or lower(name) = 'bukid & bloom';

update public.farms
set main_photo_url = 'https://images.unsplash.com/photo-1781673232370-ece15536d3d3?auto=format&fit=crop&w=1200&q=80'
where lower(name) = 'amihan cacao & mango estate';

update public.farms
set main_photo_url = 'https://images.unsplash.com/photo-1777136329498-e309891f5b61?auto=format&fit=crop&w=1200&q=80'
where lower(name) = 'tala highland apiaries';

update public.farms
set main_photo_url = 'https://images.unsplash.com/photo-1768204042020-b3c0b924e423?auto=format&fit=crop&w=1200&q=80'
where lower(name) like '%berrynest%'
   or lower(name) like '%strawberry%';

-- Any remaining farms still using legacy local placeholders get a unique distinct image
with legacy_farms as (
  select
    id,
    row_number() over (order by created_at, id) as rn
  from public.farms
  where main_photo_url is null
     or trim(main_photo_url) = ''
     or lower(main_photo_url) like '%/images/story/%'
     or lower(main_photo_url) like '%/images/admin/%'
     or lower(main_photo_url) like '%agrivisit.jpg%'
),
farm_pool(idx, url) as (
  values
    (1, 'https://images.unsplash.com/photo-1606301261162-30cf80286473?auto=format&fit=crop&w=1200&q=80'),
    (2, 'https://images.unsplash.com/photo-1643956092359-34827ed21937?auto=format&fit=crop&w=1200&q=80'),
    (3, 'https://images.unsplash.com/photo-1573710661345-610f790e1218?auto=format&fit=crop&w=1200&q=80'),
    (4, 'https://images.unsplash.com/photo-1516469719856-366b42322c23?auto=format&fit=crop&w=1200&q=80'),
    (5, 'https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&w=1200&q=80')
)
update public.farms f
set main_photo_url = p.url
from legacy_farms lf
join farm_pool p on p.idx = ((lf.rn - 1) % 5) + 1
where f.id = lf.id;

-- 2. Update Experiences (public.experiences.photo_url)
update public.experiences
set photo_url = 'https://images.unsplash.com/photo-1710425923077-1a7120a69eaa?auto=format&fit=crop&w=1200&q=80'
where id = '44444444-4444-4444-8444-444444444401'
   or lower(name) = 'orchard walk & calamansi picking'
   or lower(name) like 'orchard walk%';

update public.experiences
set photo_url = 'https://images.unsplash.com/photo-1781453641893-e1f7e08f152a?auto=format&fit=crop&w=1200&q=80'
where id = '44444444-4444-4444-8444-444444444402'
   or lower(name) = 'tablea roasting & cacao craft'
   or lower(name) like 'tablea roasting%';

update public.experiences
set photo_url = 'https://images.unsplash.com/photo-1746623691149-daeff6c67335?auto=format&fit=crop&w=1200&q=80'
where id = '44444444-4444-4444-8444-444444444403'
   or lower(name) = 'barako shade-grown coffee trail'
   or lower(name) like 'barako%';

update public.experiences
set photo_url = 'https://images.unsplash.com/photo-1758810742561-9d8732eeecd9?auto=format&fit=crop&w=1200&q=80'
where id = '44444444-4444-4444-8444-444444444404'
   or lower(name) = 'highland harvest brunch table'
   or lower(name) like 'highland harvest%';

update public.experiences
set photo_url = 'https://images.unsplash.com/photo-1784800973189-f5007969c947?auto=format&fit=crop&w=1200&q=80'
where id = '44444444-4444-4444-8444-444444444405'
   or lower(name) = 'edible bloom & herb foraging'
   or lower(name) like 'edible bloom%';

update public.experiences
set photo_url = 'https://images.unsplash.com/photo-1685540466252-8c21e7c37624?auto=format&fit=crop&w=1200&q=80'
where id = '44444444-4444-4444-8444-444444444406'
   or lower(name) = 'natural botanical dyeing workshop'
   or lower(name) like 'natural botanical%';

update public.experiences
set photo_url = 'https://images.unsplash.com/photo-1738034950582-271276c5af7d?auto=format&fit=crop&w=1200&q=80'
where lower(name) = 'farm-to-table breakfast';

update public.experiences
set photo_url = 'https://images.unsplash.com/photo-1615053835734-7752878e939e?auto=format&fit=crop&w=1200&q=80'
where lower(name) = 'seedling workshop for families';

-- Any remaining experiences still using legacy local placeholders get a unique distinct image
with legacy_experiences as (
  select
    id,
    row_number() over (order by name, id) as rn
  from public.experiences
  where photo_url is null
     or trim(photo_url) = ''
     or lower(photo_url) like '%/images/story/%'
     or lower(photo_url) like '%/images/admin/%'
     or lower(photo_url) like '%agrivisit.jpg%'
),
exp_pool(idx, url) as (
  values
    (1, 'https://images.unsplash.com/photo-1780621752668-8e8a9865dc1e?auto=format&fit=crop&w=1200&q=80'),
    (2, 'https://images.unsplash.com/photo-1793291234193-962a2bb3dba0?auto=format&fit=crop&w=1200&q=80'),
    (3, 'https://images.unsplash.com/photo-1746623691157-c4c7a3bad0c4?auto=format&fit=crop&w=1200&q=80'),
    (4, 'https://images.unsplash.com/photo-1447933601403-0c6688de566e?auto=format&fit=crop&w=1200&q=80'),
    (5, 'https://images.unsplash.com/photo-1589113705076-ff28f41a2b8b?auto=format&fit=crop&w=1200&q=80'),
    (6, 'https://images.unsplash.com/photo-1758522966019-01e7b9b39766?auto=format&fit=crop&w=1200&q=80'),
    (7, 'https://images.unsplash.com/photo-1588085142763-7ae2332f959e?auto=format&fit=crop&w=1200&q=80'),
    (8, 'https://images.unsplash.com/photo-1535202610320-919f9b13de77?auto=format&fit=crop&w=1200&q=80')
)
update public.experiences e
set photo_url = p.url
from legacy_experiences le
join exp_pool p on p.idx = ((le.rn - 1) % 8) + 1
where e.id = le.id;

commit;
