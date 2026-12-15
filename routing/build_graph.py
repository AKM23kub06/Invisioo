"""Граф пешеходных дорог Алмалинского района -> data/graph.json для своего поиска пути (lib/routeGraph.ts).
Запуск из корня: python routing/build_graph.py. Карта: участники OpenStreetMap, ODbL."""

import json

import numpy as np
from scipy.ndimage import gaussian_filter
from scipy.interpolate import RegularGridInterpolator
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

d = json.load(open("routing/osm.json", encoding="utf-8"))
z = np.load("routing/elevation.npz")
# Высоты грубые (около 30 м), без сглаживания на коротких участках появятся ложные горки
height = RegularGridInterpolator(
    (z["la"], z["lo"]), gaussian_filter(z["H"], 1.2), bounds_error=False, fill_value=None
)

# Вид дороги. Те же номера — в KIND в lib/routeGraph.ts
PATH, CROSSING, STEPS, STEPS_RAMP, YARD, STREET, BIG_STREET, AVENUE = range(8)
KIND = {
    "footway": PATH,
    "pedestrian": PATH,
    "path": PATH,
    "cycleway": PATH,
    "steps": STEPS,
    "service": YARD,
    "living_street": YARD,
    "track": YARD,
    "residential": STREET,
    "unclassified": STREET,
    "road": STREET,
    "tertiary": BIG_STREET,
    "tertiary_link": BIG_STREET,
}
ROUGH = {
    "sett",
    "cobblestone",
    "unhewn_cobblestone",
    "gravel",
    "fine_gravel",
    "pebblestone",
    "ground",
    "dirt",
    "earth",
    "sand",
    "grass",
    "unpaved",
    "mud",
    "wood",
    "grass_paver",
}
BAD_SMOOTH = {"bad", "very_bad", "horrible", "very_horrible", "impassable"}
ROUGH_BIT, TACTILE, SIDEWALK, SIGNALS, SOUND, KERB_HIGH, KERB_LOW, GATE = (1 << i for i in range(8))


def blocked(t):
    return t.get("access") in ("no", "private") and t.get("foot") not in ("yes", "designated", "permissive")


ways = []
for ids, t in d["ways"].values():
    kind = KIND.get(t["highway"], AVENUE)
    if t.get("footway") == "crossing" or t.get("path") == "crossing" or t.get("cycleway") == "crossing":
        kind = CROSSING
    if kind == STEPS and (t.get("ramp:wheelchair") == "yes" or t.get("wheelchair") == "yes"):
        kind = STEPS_RAMP
    tags = [d["nodes"][i][2] for i in ids]
    bits = 0
    if t.get("surface") in ROUGH or t.get("smoothness") in BAD_SMOOTH:
        bits |= ROUGH_BIT
    if t.get("tactile_paving") == "yes":
        bits |= TACTILE
    if any(
        t.get(k) in ("yes", "both", "left", "right")
        for k in ("sidewalk", "sidewalk:both", "sidewalk:left", "sidewalk:right")
    ):
        bits |= SIDEWALK
    if kind == CROSSING:
        near = tags + [t]
        if any(
            x.get("crossing") in ("traffic_signals", "pedestrian_signals")
            or x.get("highway") == "traffic_signals"
            or x.get("crossing:signals") == "yes"
            for x in near
        ):
            bits |= SIGNALS
        if any(x.get("traffic_signals:sound") in ("yes", "walk", "locate") for x in near):
            bits |= SOUND
        if any(x.get("tactile_paving") == "yes" for x in tags):
            bits |= TACTILE
        kerbs = {x.get("kerb") for x in tags} | (
            {"raised"} if any(x.get("barrier") == "kerb" and not x.get("kerb") for x in tags) else set()
        )
        if kerbs & {"raised", "rolled"}:
            bits |= KERB_HIGH
        elif kerbs & {"lowered", "flush", "no"}:
            bits |= KERB_LOW
    if any(x.get("barrier") in ("turnstile", "block", "stile", "kissing_gate") for x in tags):
        bits |= GATE
    # закрытые калитки рвут дорогу
    part = []
    for i, x in zip(ids, tags):
        part.append(i)
        if blocked(x):
            ways.append((kind, bits, t.get("name:ru") or t.get("name") or "", part[:-1]))
            part = []
    ways.append((kind, bits, t.get("name:ru") or t.get("name") or "", part))
ways = [w for w in ways if len(w[3]) > 1]

# Оставляем только связную часть: из отрезанных дворов никуда не дойти
index = {}
for w in ways:
    for i in w[3]:
        index.setdefault(i, len(index))
pairs = [(index[a], index[b]) for w in ways for a, b in zip(w[3], w[3][1:])]
r, c = zip(*pairs)
_, label = connected_components(
    coo_matrix((np.ones(len(r)), (r, c)), shape=(len(index),) * 2), directed=False
)
main = np.bincount(label).argmax()
ways = [w for w in ways if label[index[w[3][0]]] == main]

# Соседние номера у соседних узлов, чтобы файл был меньше
index, names = {}, {"": 0}
for w in ways:
    names.setdefault(w[2], len(names))
    for i in w[3]:
        index.setdefault(i, len(index))
pts = np.array([d["nodes"][i][:2] for i in index])
ele = np.round(height(pts) * 10).astype(int)
delta = lambda v: np.diff(v, prepend=0).tolist()
flat = []
last = 0
for kind, bits, name, ids in ways:
    flat += [kind, bits, names[name], len(ids)]
    for i in ids:
        flat.append(index[i] - last)
        last = index[i]
# Узлы, где есть светофор: через них улицу переходят, даже если переход не нарисован
lights = sorted(
    n
    for i, n in index.items()
    if d["nodes"][i][2].get("highway") == "traffic_signals"
    or d["nodes"][i][2].get("crossing") in ("traffic_signals", "pedestrian_signals")
)
out = {
    "lights": delta(np.array(lights)),
    "lat": delta(np.round(pts[:, 0] * 1e6).astype(int)),
    "lng": delta(np.round(pts[:, 1] * 1e6).astype(int)),
    "ele": delta(ele),
    "names": list(names),
    "ways": flat,
}
with open("data/graph.json", "w", encoding="utf-8") as f:
    json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
print(
    len(index),
    "узлов,",
    len(ways),
    "дорог, лестниц",
    sum(w[0] in (STEPS, STEPS_RAMP) for w in ways),
    "переходов",
    sum(w[0] == CROSSING for w in ways),
    "высоты",
    ele.min() / 10,
    ele.max() / 10,
)
