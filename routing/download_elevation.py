"""Высоты по сетке 45 м с сервера Valhalla -> routing/elevation.npz"""

import json, urllib.request as u, numpy as np, time

S, W, N, E = 43.2292 - 0.001, 76.8583 - 0.001, 43.2744 + 0.001, 76.9537 + 0.001
step = 45
ny = int((N - S) * 111200 / step) + 2
nx = int((E - W) * 111200 * np.cos(np.radians(43.25)) / step) + 2
la = np.linspace(S, N, ny)
lo = np.linspace(W, E, nx)
P = [(a, b) for a in la for b in lo]
H = []
print(ny, nx, len(P))
B = 1000
i = 0
while i < len(P):
    q = {"shape": [{"lat": round(a, 6), "lon": round(b, 6)} for a, b in P[i : i + B]], "range": False}
    for k in range(4):
        try:
            h = json.load(
                u.urlopen(
                    u.Request(
                        "https://valhalla1.openstreetmap.de/height",
                        json.dumps(q).encode(),
                        {"Content-Type": "application/json", "User-Agent": "INvisioo student map"},
                    ),
                    timeout=60,
                )
            )["height"]
            break
        except Exception as e:
            print(i, e, getattr(e, "read", lambda: b"")()[:200])
            time.sleep(5)
    else:
        raise SystemExit("нет высот")
    H += h
    i += B
    time.sleep(1.3)
H = np.array(H, float).reshape(ny, nx)
np.savez("routing/elevation.npz", H=H, la=la, lo=lo)
print(H.min(), H.max(), H[0].mean(), H[-1].mean())
