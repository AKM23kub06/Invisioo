"""Улицы Алмалинского района из OpenStreetMap -> routing/osm.json. Запускать редко: это живой сервер."""

import json
import time
import urllib.error
import urllib.request as u
import xml.etree.ElementTree as E

S, W, N_, E_ = 43.2292, 76.8583, 43.2744, 76.9537
nodes = {}
ways = {}


def get(b, d=0):
    try:
        s = u.urlopen(
            u.Request(
                "https://api.openstreetmap.org/api/0.6/map?bbox=%.4f,%.4f,%.4f,%.4f" % b,
                headers={"User-Agent": "INvisioo student accessibility map (one-time download)"},
            ),
            timeout=180,
        ).read()
    except urllib.error.HTTPError as e:
        if e.code == 400 and d < 2:
            m = (b[0] + b[2]) / 2
            get((b[0], b[1], m, b[3]), d + 1)
            get((m, b[1], b[2], b[3]), d + 1)
            return
        raise
    r = E.fromstring(s)
    print(b, len(s) // 1000, "КБ", flush=True)
    for n in r.findall("node"):
        nodes[n.get("id")] = (
            float(n.get("lat")),
            float(n.get("lon")),
            {t.get("k"): t.get("v") for t in n.findall("tag")},
        )
    for w in r.findall("way"):
        t = {x.get("k"): x.get("v") for x in w.findall("tag")}
        if "highway" in t:
            ways[w.get("id")] = ([x.get("ref") for x in w.findall("nd")], t)
    time.sleep(3)


dx, dy = (E_ - W) / 4, (N_ - S) / 2
for i in range(4):
    for j in range(2):
        get((W + i * dx, S + j * dy, W + (i + 1) * dx, S + (j + 1) * dy))
BAD = {
    "motorway",
    "motorway_link",
    "construction",
    "proposed",
    "raceway",
    "abandoned",
    "platform",
    "corridor",
    "razed",
    "elevator",
    "bus_stop",
}
ways = {
    k: v
    for k, v in ways.items()
    if v[1]["highway"] not in BAD
    and v[1].get("area") != "yes"
    and v[1].get("foot") != "no"
    and not (
        v[1].get("access") in ("no", "private")
        and v[1].get("foot") not in ("yes", "designated", "permissive")
    )
}
ref = {x for a, _ in ways.values() for x in a}
nodes = {k: v for k, v in nodes.items() if k in ref}
json.dump(dict(nodes=nodes, ways=ways), open("routing/osm.json", "w"), ensure_ascii=False)
print(len(nodes), len(ways))
