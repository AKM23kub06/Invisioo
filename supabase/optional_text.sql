-- Текст отзыва теперь по желанию: можно поставить оценку и приложить фото без комментария.
-- Запустить один раз в Supabase → SQL Editor.
alter table place_reviews drop constraint if exists place_reviews_body_check;
alter table place_reviews add constraint place_reviews_body_check check (char_length(body) <= 2000);
