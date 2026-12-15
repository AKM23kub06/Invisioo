-- Проверка отзывов по тексту и фото. Запустить один раз после reviews.sql и points.sql.
-- Повторный запуск безопасен.

alter table public.place_reviews
  add column if not exists claims       jsonb, -- что отметил сам человек, без дополнений из текста
  add column if not exists text_answers jsonb, -- что модель поняла из текста
  add column if not exists text_model   text,  -- версия модели текста
  add column if not exists photo_model  text;  -- версия модели фото
