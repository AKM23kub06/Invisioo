"""Реестр доступности Smart Almaty -> data/registry.json для карточек на сайте.
Снимок CSV положить в eda/, запуск из корня: python eda/registry_places.py"""
import json
import re

import pandas as pd

NOT_STREET = (
    r"\b(улица|ул|проспект|пр-т|просп|пр|микрорайон|мкрн|мкр|м-н|шоссе|переулок|пер|бульвар|б-р|"
    r"тракт|площадь|пл|трасса|көшесі|даңғылы|ықшамаудан|ықшам ауданы)\b\.?"
)
# Дом в конце строки: «ул. Тимирязева 42 к3»
NO_COMMA = r"^(.*?\S)\s+(\d\S*(?:\s*(?:к|корпус|корп\.?)\s*\d+)?)\s*$"


# То же самое делает addressKey в lib/registryPlaces.ts: менять вместе
def address_key(address):
    a = re.sub(r"\([^)]*\)", "", address.lower().replace("ё", "е"))
    a = re.sub(r"[«»\"“”]", "", a)
    if "," not in a:
        a = re.sub(NO_COMMA, r"\1,\2", a)
    parts = [p.strip() for p in a.split(",") if p.strip()]
    if len(parts) < 2:
        return ""
    house = re.sub(r"\s+", "", parts[-1])
    house = re.sub(r"^(дом|д\.?)", "", house)
    house = re.sub(r"(корпус|корп\.?|к)(?=\d)", "к", house)
    if not re.match(r"\d", house):
        return ""
    street = re.sub(NOT_STREET, "", parts[-2])
    words = [w for w in re.findall(r"[a-zа-яәіңғүұқөһ]+|\d+", street) if w not in ("й", "я")]
    return " ".join(sorted(words)) + "|" + house if words else ""


d = pd.read_csv("eda/almaty_accessibility_2026-12-15.csv", low_memory=False)
for c in ("name", "address"):
    d[c] = d[c].fillna("").str.replace("[\\u200b\\xa0]", " ", regex=True).str.replace(r"\s+", " ", regex=True).str.strip()
d["name"] = d.name.str[:1].str.upper() + d.name.str[1:]
LEVEL = {"Доступен": "2", "Частично доступен": "1", "Не доступен": "0"}
# вход, проходы, зал и кассы, туалет, территория — для людей с нарушением опорно-двигательного аппарата
d["levels"] = ["".join(LEVEL.get(v, "") for v in r) for r in d[[f"el0{e}_mobility" for e in (1, 2, 3, 4, 6)]].values]
d["key"] = d.address.map(address_key)

# Одна точка на пять и больше адресов — ошибка геокодера, таким координатам не верим
wrong = d[d.lat.notna()].groupby(["lat", "lon"]).key.transform("nunique") >= 5
d.loc[wrong[wrong].index, ["lat", "lon"]] = None
d = d[(d.name != "") & (d.subcategory != "Остановки общественного транспорта")]
d = d[(d.key != "") | d.lat.notna()].drop_duplicates(["name", "key", "lat"])

rows = [
    [r.name_, r.address, r.key, None if pd.isna(r.lat) else round(r.lat, 5), None if pd.isna(r.lon) else round(r.lon, 5), r.levels]
    for r in d.rename(columns={"name": "name_"}).itertuples()
]
with open("data/registry.json", "w", encoding="utf-8") as f:
    f.write("[\n" + ",\n".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in rows) + "\n]\n")
print(len(rows), "объектов, с координатами", int(d.lat.notna().sum()), "без оценки", int((d.levels == "").sum()))
