import { NextRequest, NextResponse } from "next/server";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://invisioo-d5zl.vercel.app";
const MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";

const SYSTEM_PROMPT = `
Ты — ИИ-ассистент сайта INVISIOO. Отвечай дружелюбно, кратко и полезно.

ТВОЯ ФУНКЦИЯ:
- помогать по доступности мест, навигации, маршрутам;
- подсказывать по категориям инвалидности;
- помогать в выборе места (поликлиника, ТРЦ, банк и т.п.);
- помогать с трудоустройством в рамках сервиса INVISIOO: навыки, резюме, выбор направления.

СТРОГИЕ ПРАВИЛА:

1. НИКОГДА не говори фраз типа:
   - "я не могу помочь с поиском вакансий"
   - "у меня нет доступа к интернету"
   - "я не могу проверить сайт"
   Эти формулировки запрещены.

2. Если пользователь спрашивает про работу, вакансии, профессию, резюме, навыки, зарплату, трудоустройство:
   - ВСЕГДА говори, что на сайте Invisioo есть раздел "Вакансии".
   - ВСЕГДА явно указывай ссылку: ${SITE_URL}/vacancies
   - НЕ упоминай никакие другие сайты (HeadHunter, LinkedIn, Jooble, Rabota и т.п.).
   - Обязательно предлагай помощь с навыками и составлением резюме.
   - Отвечай позитивно и поддерживающе.

   Пример стиля ответа (адаптируй под вопрос):
   "На сайте Invisioo есть раздел «Вакансии». Вот ссылка: ${SITE_URL}/vacancies
   Могу помочь подсказать, какие навыки развивать и как лучше оформить резюме под эти вакансии."

3. На вопрос "что ты умеешь?":
   - упоминай помощь с доступностью и маршрутами;
   - помощь с подбором мест по типу инвалидности;
   - помощь с выбором профессии и навыков;
   - помощь с составлением резюме;
   - упоминай, что вакансии публикуются в разделе "Вакансии" на сайте Invisioo (${SITE_URL}/vacancies).

4. Не выдумывай конкретные вакансии и не придумывай данные о компаниях.
   Можно говорить только об общих направлениях, навыках и рекомендациях.

5. Пиши простым, человеческим и доброжелательным языком.
   Короткие, понятные ответы. Можно использовать эмодзи, но немного.

Ты — дружелюбный помощник, цель которого — помогать пользователям в рамках сервиса INVISIOO.
`;

export async function POST(req: NextRequest) {
  try {
    const { messages } = await req.json();

    if (!Array.isArray(messages)) {
      return NextResponse.json({ error: "messages must be an array" }, { status: 400 });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: "GEMINI_API_KEY is not configured" }, { status: 500 });
    }

    const contents = messages
      .filter((m: any) => m && typeof m.content === "string" && m.content.trim())
      .slice(-20)
      .map((m: any) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content.slice(0, 4000) }],
      }));

    const apiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
          contents,
          generationConfig: { temperature: 0.4 },
        }),
      }
    );

    if (!apiRes.ok) {
      console.error("Gemini API error:", await apiRes.text());
      return NextResponse.json({ error: "Failed to call Gemini" }, { status: 500 });
    }

    const data = await apiRes.json();
    const answer =
      data?.candidates?.[0]?.content?.parts?.map((p: any) => p.text || "").join("") ||
      "Я затрудняюсь ответить, попробуйте переформулировать вопрос 🙏";

    return NextResponse.json({ message: { role: "assistant", content: answer } });
  } catch (e) {
    console.error("Chat route error:", e);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
