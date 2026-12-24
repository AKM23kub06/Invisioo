This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Отзывы с фото

Отзывы и фото хранятся в Supabase. Подключение (один раз):

1. Supabase → SQL Editor → вставить `supabase/reviews.sql` → Run, затем так же `supabase/points.sql`, `supabase/checks.sql` и `supabase/places.sql`.
2. Supabase → Settings → API Keys → скопировать секретный ключ (`service_role` или `sb_secret_…`).
3. Vercel → Settings → Environment Variables → добавить `SUPABASE_SERVICE_ROLE_KEY` → сделать Redeploy.

Секретный ключ нельзя класть в GitHub и называть с `NEXT_PUBLIC_`.
Скрыть плохой отзыв: таблица `place_reviews`, поле `hidden` = `true`.

## Проверка отзывов моделями

Каждый отзыв проверяется на сервере двумя моделями из папки `models/`:

- `invisioo-yolo.onnx` — ищет элементы доступности на фото;
- `invisioo-text.onnx` и `invisioo-text-vocab.txt` — понимают из текста, что есть и чего нет.

Нет YOLO — у отзыва будет «Фото ждёт проверки». Нет модели текста — его разбирают правила из `lib/textRules.ts`.
После замены файла модели старые отзывы перепроверяются сами, когда их открывают.

YOLO переводится в нужный формат так:

```bash
yolo export model=best.pt format=onnx imgsz=512
```

Порядок классов в `data.yaml` должен совпадать с `YOLO_CLASSES` в `lib/features.ts`:

```
accessible_toilet, call_button, curb_cut, disabled_parking, elevator, ramp, stairs, tactile_paving
```

## Цвет места, районы и зоны

- Цвет места считает `lib/placeStatus.ts` только по проверенным отзывам. Нет их — у мест команды остаётся её оценка, у точек людей серый.
- «Районы» — реестр доступности Smart Almaty (снимок от 15.12.2026), район сравнивается со средним по городу. Цифры в `lib/registry.ts` создаёт `eda/districts.py`. Отзывы людей показаны отдельной строкой, если проверенных мест три и больше.
- «Зоны» — PINN из `lib/pinnField.ts`: сеть решает уравнение `u − L²∇²u = источник`. Обучение и метрики — в `ml/`.

## Городской реестр в карточке

При нажатии на здание `/api/registry` ищет записи Smart Almaty по адресу и координатам (`lib/registryPlaces.ts`). Данные — `data/registry.json`, их готовит `eda/registry_places.py`. Магазин можно выбрать нажатием, сервер сверяет его с реестром. Если проверенные отзывы спорят с реестром, карточка об этом пишет.

Реестр — ориентир, а не истина: 353 места с одним названием и адресом записаны в нём дважды, и туалет оценён одинаково только у 45% из них (каппа Коэна 0,04).

## Названия мест

Название подставляется по координатам. Если в Vercel задан `DGIS_API_KEY` (ключ 2ГИС, platform.2gis.ru), берём из 2ГИС, иначе из OpenStreetMap.
