import type { Answers, FeatureId } from "@/lib/features";

// Простой разбор отзыва по словам: что есть, чего нет. Работает, пока нет обученной модели,
// и служит точкой сравнения для неё.

const NO =
  / (нет|нету|ни|без|жоқ|негде|нечем|нельзя|невозможно|отсутств\S*|не (было|видно|хватает|сделал\S*|работает|попасть|заехать|проходит|нашл\S*|нашел|предусмотр\S*|приспособлен\S*|реагирует|положили|съехать|перебраться|понижен\S*)|никто не|вечно занят\S*|закрыт\S*|сломан\S*|отключен\S*|на ремонте|хотелось бы|хорошо бы|поставьте|сделают|обрывается|убрали|вместо|тесн\S*) /;
const YES = / (есть|бар|имеется|на месте|работает|установлен\S*) /;

const MENTION: [FeatureId, RegExp, RegExp | null][] = [
  // второй шаблон — уточнение: без него слово само по себе ещё ничего не значит
  ["ramp", / (п[ао]ндус\S*|рамп\S*|съезд\S* для колясок) /, null],
  ["elevator", / (лифт\S*|под[ъь]?емник\S*) /, null],
  ["call_button", / (кноп\S*|звон(ок|ка|ком)|түйме\S*) /, /вызов|вызв|персонал|помощ|инвалид|позвать|сотрудник|шақыру|нажал|нажим/],
  ["tactile_paving", / (тактил\S*|плитк\S*|дорожк\S*) /, /тактил|незряч|слеп|слабовид|желт/],
  ["disabled_parking", / (парков\S*|припарков\S*|стоянк\S*|тұрақ|мест\S*) /, /инвалид|мүгедек/],
  ["accessible_toilet", / (туалет\S*|санузел|санузл\S*|уборн\S*|дәретхана) /, /инвалид|поручн|коляс|доступн|широк|просторн|бар /],
];

const STAIRS = / (ступен\S*|лестниц\S*|порог\S*|баспалдақ\S*) /;
const LEVEL = / (ровныйвход|вход ровн\S*|ровн\S* вход\S*|на (одном )?уровне) /;
const CURB = / (бордюр\S*|съезд\S* с (тротуара|бордюра)|с тротуара|заезд\S* на тротуар|тротуар высок\S*) /;
const CURB_BAD = / (высок\S*|мешает|через) /;

export function textRules(review: string): Answers {
  const out: Answers = {};
  const sentences = review
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/вход\S* (без|на) (ступен\S*|порог\S*|лестниц\S*|уровне земли)/g, "ровныйвход")
    .split(/[.!?\n;()]+/);

  for (const sentence of sentences) {
    const clauses = sentence
      .replace(/\s+/g, " ")
      .replace(/ и (?=(нет|нету|есть|без) )/g, ", ")
      .split(/,| но | а | зато | однако | хотя | бірақ /);

    let carried: "yes" | "no" | null = null; // «нет пандуса, лифта»: отказ переходит дальше
    for (const raw of clauses) {
      const c = ` ${raw.replace(/[^\p{L}\p{N} ]/gu, " ").replace(/\s+/g, " ").trim()} `;
      const clean = c.replace(/ не могу сказать что нет /, " ");
      const own = NO.test(clean) ? "no" : YES.test(clean) ? "yes" : null;
      const polarity = own ?? carried ?? "yes";
      if (own) carried = own;

      for (const [id, word, detail] of MENTION) {
        if (!word.test(clean)) continue;
        const generic = detail && !detail.test(clean);
        // «туалет грязный» — не про доступность, а «туалета нет» — уже про неё
        if (generic && (polarity === "yes" || id === "disabled_parking")) continue;
        out[id] = polarity;
      }

      if (CURB.test(clean))
        out.curb_cut = polarity === "no" || CURB_BAD.test(clean) ? "no" : "yes";

      if (LEVEL.test(clean)) out.step_free = polarity;
      else if (STAIRS.test(clean)) out.step_free = polarity === "no" ? "yes" : "no";
    }
  }
  return out;
}
