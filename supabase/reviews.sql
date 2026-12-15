-- Отзывы с фото. Запустить один раз: Supabase → SQL Editor → New query → вставить → Run.
-- Повторный запуск безопасен.

create table if not exists public.place_reviews (
  id            uuid primary key default gen_random_uuid(),
  place_id      text not null check (char_length(place_id) between 1 and 100),
  author_name   text not null default 'Анонимно' check (char_length(author_name) <= 60),
  user_key      text not null,                  -- хеш, не email
  ip_key        text,                           -- хеш, только для защиты от спама
  rating        smallint not null check (rating between 1 and 5),
  body          text not null check (char_length(body) between 1 and 2000),
  features_yes  text[] not null default '{}',
  features_no   text[] not null default '{}',
  photos        text[] not null default '{}',   -- пути в хранилище review-photos
  detections    jsonb,                          -- что нашла YOLO; null = модель не запускалась
  hidden        boolean not null default false, -- true = убрать отзыв с сайта
  created_at    timestamptz not null default now()
);

create index if not exists place_reviews_place_idx
  on public.place_reviews (place_id, created_at desc);
create index if not exists place_reviews_user_idx
  on public.place_reviews (user_key, created_at desc);
create index if not exists place_reviews_ip_idx
  on public.place_reviews (ip_key, created_at desc);

-- Напрямую из браузера таблица закрыта: читать и писать может только сервер сайта.
alter table public.place_reviews enable row level security;
revoke all on public.place_reviews from anon, authenticated;
grant select, insert, update, delete on public.place_reviews to service_role;

-- Голоса «есть / нет». От одного человека считается только его последний ответ.
create or replace view public.place_feature_votes
with (security_invoker = true) as
with answers as (
  select r.place_id, r.user_key, r.created_at, f.feature, f.present
  from public.place_reviews r
  cross join lateral (
    select unnest(r.features_yes) as feature, true as present
    union all
    select unnest(r.features_no), false
  ) f
  where not r.hidden
),
latest as (
  select distinct on (place_id, user_key, feature) place_id, feature, present
  from answers
  order by place_id, user_key, feature, created_at desc
)
select place_id,
       feature,
       count(*) filter (where present)::int     as yes_count,
       count(*) filter (where not present)::int as no_count
from latest
group by place_id, feature;

revoke all on public.place_feature_votes from anon, authenticated;
grant select on public.place_feature_votes to service_role;

-- Хранилище фото: смотреть могут все, загружать — только сервер сайта.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('review-photos', 'review-photos', true, 2097152, array['image/jpeg'])
on conflict (id) do nothing;
