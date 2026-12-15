-- Адрес у точек, которые поставили люди. Запустить один раз после points.sql.
-- Повторный запуск безопасен.

alter table public.map_points add column if not exists address text not null default '';

create or replace view public.map_points_visible
with (security_invoker = true) as
select p.id, p.name, p.lat, p.lng, p.created_at,
       coalesce((
         select array_agg(ph.path order by r.created_at desc)
         from public.place_reviews r
         cross join lateral unnest(r.photos) as ph(path)
         where r.place_id = p.id and not r.hidden
       ), '{}') as photos,
       p.address
from public.map_points p
where exists (
  select 1 from public.place_reviews r where r.place_id = p.id and not r.hidden
);
