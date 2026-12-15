"""Реестр доступности Smart Almaty -> lib/registry.ts. Снимок CSV положить в eda/, запуск из корня: python eda/districts.py"""
import json
import pandas as pd

d = pd.read_csv("eda/almaty_accessibility_2026-12-15.csv", low_memory=False)
d["district"] = d.district.str.replace(" район", "")
S = {"Доступен": 1, "Частично доступен": 0.5, "Не доступен": 0}
K = {"вход": 1, "пути": 2, "зоны": 3, "туалет": 4, "территория": 6}
for k, e in K.items():
    d[k] = d[f"el0{e}_mobility"].map(S)
n=lambda s:s.fillna('').str.lower().str.replace('[​\xa0"«»“”]','',regex=True).str.replace(r'\s+',' ',regex=True).str.strip()
d['nm'],d['ad']=n(d.name),n(d.address).str.replace(' ','')
v=d[d.вход.notna()&d.district.notna()].copy(); print('обследовано',len(v))
junk=(v.nm=='')&(v.ad==''); print('без имени и адреса',junk.sum()); v=v[~junk]
z=v.duplicated(['nm','ad'],keep='first')&(v.ad!=''); print('повторов',z.sum()); v=v[~z]
v["idx"] = v[list(K)].mean(axis=1)

K = [("all", "idx"), ("entrance", "вход"), ("paths", "пути"), ("service", "зоны"), ("toilet", "туалет"), ("territory", "территория")]
Z = 2.73  # 95% с поправкой на 8 районов
out={}; city={a:round(v[b].mean(),4) for a,b in K}
for n,g in v.groupby('district'):
    r={}
    for a,b in K:
        m,se=g[b].mean(),g[b].std()/len(g)**.5; dlt=m-v[b].mean(); r[a]=[round(m,4),(1 if dlt>0 else -1) if abs(dlt)>Z*se else 0]
    out[n+' район']=dict(count=len(g),score=r)
rows='\n'.join(f'  "{n}": {{\n    count: {o["count"]},\n    score: {{ '+', '.join(f'{a}: [{x[0]}, {x[1]}]' for a,x in o['score'].items())+' },\n  },' for n,o in out.items())
open('lib/registry.ts','w').write(f'''// Посчитано скриптом eda/districts.py. Источник: реестр доступности Smart Almaty
// (opendata.smartalmaty.kz/inva), снимок 15.12.2026, {len(v)} обследованных объектов без повторов.
// Берём оценки для людей с нарушением опорно-двигательного аппарата: по кресло-коляске в реестре
// почти у всех объектов стоит одно и то же, и районы по ней не различить.
export type Aspect = "all" | "entrance" | "paths" | "service" | "toilet" | "territory";

export const ASPECTS: [Aspect, string][] = [
  ["all", "Всё вместе"],
  ["entrance", "Вход"],
  ["paths", "Проходы внутри"],
  ["service", "Зал и кассы"],
  ["toilet", "Туалет"],
  ["territory", "Территория"],
];

// Объект реестра в карточке места. levels — вход, проходы, зал, туалет, территория:
// 2 — доступно, 1 — частично, 0 — недоступно. Пустая строка — город ещё не проверял.
export type RegistryItem = {{ name: string; address: string; levels: string }};
export const LEVEL_ASPECTS: Aspect[] = ["entrance", "paths", "service", "toilet", "territory"];

// Доступно = 1, частично = 0,5, недоступно = 0. Среднее по городу.
export const CITY: Record<Aspect, number> = {json.dumps(city).replace('"','')};

// [среднее по району, сравнение с городом]: 1 — лучше, -1 — хуже, 0 — разница в пределах погрешности
export type Compared = -1 | 0 | 1;
export const REGISTRY: Record<
  string,
  {{ count: number; score: Record<Aspect, [number, Compared]> }}
> = {{
{rows}
}};
''')
