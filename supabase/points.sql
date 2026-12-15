-- Точки, которые люди поставили сами. Запустить один раз после reviews.sql.
-- Повторный запуск безопасен.

create table if not exists public.map_points (
  id         text primary key,
  name       text not null check (char_length(name) between 1 and 100),
  lat        double precision not null check (lat between -90 and 90),
  lng        double precision not null check (lng between -180 and 180),
  created_at timestamptz not null default now()
);

alter table public.map_points enable row level security;
revoke all on public.map_points from anon, authenticated;
grant select, insert, update, delete on public.map_points to service_role;

-- На карте видны только точки, у которых есть хотя бы один не скрытый отзыв.
create or replace view public.map_points_visible
with (security_invoker = true) as
select p.id, p.name, p.lat, p.lng, p.created_at,
       coalesce((
         select array_agg(ph.path order by r.created_at desc)
         from public.place_reviews r
         cross join lateral unnest(r.photos) as ph(path)
         where r.place_id = p.id and not r.hidden
       ), '{}') as photos
from public.map_points p
where exists (
  select 1 from public.place_reviews r where r.place_id = p.id and not r.hidden
);

revoke all on public.map_points_visible from anon, authenticated;
grant select on public.map_points_visible to service_role;
