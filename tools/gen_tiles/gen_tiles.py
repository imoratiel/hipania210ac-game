#!/usr/bin/env python3
"""
gen_tiles.py — Genera tiles XYZ del terreno con estilo pintado ("Tabula aenea").

Cada celda H3 conserva su terreno y un borde fino, pero por dentro lleva textura:
parcelas en el cultivo, copas en el bosque, charcas en la marisma, láminas de agua
con orillas en los ríos, aguas someras y olas junto a la costa.

Todo se calcula en coordenadas de píxel del mundo (Web Mercator) con ruido
determinista: cada tile se pinta por separado y casa con sus vecinos.

Uso:
  pip install -r tools/gen_tiles/requirements.txt
  python tools/gen_tiles/gen_tiles.py                        # zoom 4–12, WebP
  python tools/gen_tiles/gen_tiles.py --min-zoom 10 --max-zoom 12 \
      --bbox 36.6,-6.6,37.2,-5.9 --out C:/tmp/tiles_prueba     # zona de prueba
  python tools/gen_tiles/gen_tiles.py --cells-file celdas.csv   # sin BD (h3,terreno)
"""

import argparse
import json
import math
import multiprocessing as mp
import time
from pathlib import Path

import h3
import numpy as np
from PIL import Image, ImageDraw

# ── Compatibilidad h3 v3 / v4 ────────────────────────────────────────────────
if not hasattr(h3, 'cell_to_latlng'):
    h3.cell_to_latlng   = h3.h3_to_geo             # type: ignore[attr-defined]
    h3.cell_to_boundary = h3.h3_to_geo_boundary    # type: ignore[attr-defined]
    h3.grid_ring        = h3.hex_ring              # type: ignore[attr-defined]
    h3.int_to_str       = h3.h3_to_string          # type: ignore[attr-defined]

# ── Configuración ───────────────────────────────────────────────────────────

BBOX = {'min_lat': 35.0, 'max_lat': 44.2, 'min_lon': -9.8, 'max_lon': 4.5}
ZOOM_LEVELS = [4, 5, 6, 7, 8, 9, 10, 11, 12]
TILE_SIZE = 256
OUTPUT_DIR = Path(__file__).parent.parent.parent / 'server' / 'tiles'
WEBP_QUALITY = 82

# Background outside the data (matches the UI's deep umbra)
NO_DATA_RGB = (36, 28, 22)

# Feature sizes below are in pixels at zoom 12 (hex spacing ≈ 80 px there);
# they shrink with the zoom so far-out tiles turn the detail into grain.
REF_ZOOM = 12

# Terrain names in terrain_types → render style
TERRAIN_STYLE = {
    'Mar': 'sea', 'Agua': 'lake',
    'Río': 'river', 'Puente': 'bridge',
    'Pantanos': 'marsh', 'Costa': 'sand',
    'Tierras de Cultivo': 'farm', 'Llanura': 'farm',
    'Tierras de Secano': 'dry', 'Estepas': 'steppe',
    'Bosque': 'forest', 'Espesuras': 'thicket',
    'Cerros': 'hills', 'Colinas': 'hills',
    'Alta Montaña': 'mountain', 'Asentamiento': 'settlement',
}
STYLES = ['sea', 'lake', 'river', 'bridge', 'marsh', 'sand', 'farm', 'dry', 'steppe',
          'forest', 'thicket', 'hills', 'mountain', 'settlement']
S = {name: i for i, name in enumerate(STYLES)}
OPEN_WATER = {S['sea'], S['lake']}            # shoreline, shallows, waves
CHANNEL = {S['river'], S['bridge']}          # water body drawn inside the cell
WET = OPEN_WATER | CHANNEL                   # not "land" for the shoreline


# ── Proyección ──────────────────────────────────────────────────────────────

def lat_lon_to_tile(lat: float, lon: float, zoom: int) -> tuple[int, int]:
    n = 2 ** zoom
    x = int((lon + 180) / 360 * n)
    lat_r = math.radians(lat)
    y = int((1 - math.log(math.tan(lat_r) + 1 / math.cos(lat_r)) / math.pi) / 2 * n)
    return x, y


def world_px(lat, lon, zoom):
    """Vectorised lat/lon → world pixel coordinates at a zoom."""
    s = TILE_SIZE * 2 ** zoom
    lat_r = np.radians(lat)
    x = (np.asarray(lon) + 180) / 360 * s
    y = (1 - np.log(np.tan(lat_r) + 1 / np.cos(lat_r)) / math.pi) / 2 * s
    return x, y


# ── Ruido determinista en coordenadas del mundo ─────────────────────────────

_MASK = np.uint64(0xFFFFFFFF)


def _hash(ix, iy, seed):
    h = (ix.astype(np.int64) * 374761393 + iy.astype(np.int64) * 668265263 + seed * 1442695041) & 0xFFFFFFFF
    h = h.astype(np.uint64)
    h = ((h ^ (h >> np.uint64(13))) * np.uint64(1274126177)) & _MASK
    h = h ^ (h >> np.uint64(16))
    return (h & np.uint64(0xFFFFFF)).astype(np.float64) / float(0xFFFFFF)


def _vnoise(x, y, scale, seed):
    xs, ys = x / scale, y / scale
    ix, iy = np.floor(xs), np.floor(ys)
    fx, fy = xs - ix, ys - iy
    fx, fy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
    a, b = _hash(ix, iy, seed), _hash(ix + 1, iy, seed)
    c, d = _hash(ix, iy + 1, seed), _hash(ix + 1, iy + 1, seed)
    top = a + (b - a) * fx
    return top + ((c + (d - c) * fx) - top) * fy


def fbm(x, y, scale, seed, octaves=4):
    v, amp, tot = 0.0, 1.0, 0.0
    for o in range(octaves):
        v = v + _vnoise(x, y, scale / 2 ** o, seed + o * 17) * amp
        tot += amp
        amp *= 0.5
    return v / tot


def worley(x, y, s, seed):
    """F1, F2 and a random id of the nearest jittered point (grid cell size s)."""
    gx, gy = np.floor(x / s), np.floor(y / s)
    f1 = np.full(x.shape, 1e9)
    f2 = np.full(x.shape, 1e9)
    pid = np.zeros(x.shape)
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            cx, cy = gx + dx, gy + dy
            px = (cx + 0.15 + 0.7 * _hash(cx, cy, seed)) * s
            py = (cy + 0.15 + 0.7 * _hash(cx, cy, seed + 1)) * s
            d = np.hypot(x - px, y - py)
            closer = d < f1
            f2 = np.where(closer, f1, np.minimum(f2, d))
            pid = np.where(closer, _hash(cx, cy, seed + 2), pid)
            f1 = np.where(closer, d, f1)
    return f1, f2, pid


def smooth(e0, e1, x):
    span = np.asarray(e1 - e0, dtype=np.float64)
    span = np.where(span == 0, 1e-6, span)   # equal edges at far zooms → a hard step
    t = np.clip((x - e0) / span, 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    t = np.asarray(t, dtype=np.float64)
    if t.ndim == 1:
        t = t[:, None]
    return a + (b - a) * t


def rgb(*v):
    return np.array(v, dtype=np.float64)


# ── Texturas por terreno (x, y: 1-D world px; sz: feature size → px) ────────

def tex_sea(x, y, sz, dl):
    n = fbm(x, y, sz(60), 11)
    c = mix(rgb(46, 82, 102), rgb(92, 146, 146), np.exp(-np.maximum(dl, 0) / sz(55)) * 0.9)
    c = c + (n[:, None] - 0.5) * 14
    waves = np.sin(dl / sz(7.5) + n * 5) > 0.93
    fade = np.exp(-np.maximum(dl, 0) / sz(90)) * smooth(sz(8), sz(16), dl)
    return mix(c, rgb(178, 206, 198), waves * fade * 0.55)


def tex_lake(x, y, sz, dl):
    n = fbm(x, y, sz(40), 13)
    c = mix(rgb(60, 104, 118), rgb(92, 140, 140), np.exp(-np.maximum(dl, 0) / sz(30)) * 0.8)
    return c + (n[:, None] - 0.5) * 10


def tex_meadow(x, y, sz):
    """Ground of river cells: wet meadow (the water is drawn on top)."""
    n = fbm(x, y, sz(18), 31)
    return mix(rgb(118, 140, 88), rgb(138, 154, 98), n)


def tex_sand(x, y, sz):
    n = fbm(x, y, sz(14), 21)
    return rgb(214, 192, 140) + (n[:, None] - 0.5) * 30


def tex_marsh(x, y, sz):
    n = fbm(x, y, sz(26), 41)
    c = mix(rgb(104, 124, 96), rgb(124, 138, 104), n)
    pools = smooth(0.58, 0.62, fbm(x, y, sz(30), 43))
    c = mix(c, rgb(80, 112, 112), pools * 0.85)
    f1, _, _ = worley(x, y, sz(6), 45)
    reeds = (f1 < sz(0.9)) & (pools < 0.3)
    return mix(c, rgb(70, 88, 64), reeds * 0.45)


FIELD_PALETTE = np.array([[164, 164, 96], [184, 174, 106], [150, 156, 92], [176, 162, 108]], float)


def tex_farm(x, y, sz):
    f1, f2, fid = worley(x, y, sz(36), 51)
    c = FIELD_PALETTE[np.minimum((fid * 4).astype(int), 3)]
    ang = fid * math.pi
    furrow = np.sin((x * np.cos(ang) + y * np.sin(ang)) / sz(1.6))
    c = c + furrow[:, None] * 3.5
    hedge = smooth(sz(1.4), 0, f2 - f1)
    return mix(c, rgb(120, 128, 78), hedge * 0.5)


def tex_steppe(x, y, sz, dry=False):
    n = fbm(x, y, sz(22), 61)
    lo, hi = (rgb(186, 166, 112), rgb(206, 186, 130)) if dry else (rgb(176, 162, 106), rgb(198, 182, 124))
    c = mix(lo, hi, n)
    f1, _, pid = worley(x, y, sz(7), 63)
    tuft = (f1 < sz(1.1)) & (pid < (0.3 if dry else 0.45))
    return mix(c, rgb(132, 128, 78), tuft * 0.8)


def tex_forest_floor(x, y, sz):
    """Ground of forest cells; the canopy is painted on top as a continuous field."""
    n = fbm(x, y, sz(20), 73)
    return mix(rgb(156, 150, 96), rgb(172, 164, 106), n)


def tex_hill_ground(x, y, sz):
    n = fbm(x, y, sz(24), 83)
    return mix(rgb(168, 140, 96), rgb(188, 160, 112), n)


def tex_rock_ground(x, y, sz):
    n = fbm(x, y, sz(16), 85)
    return mix(rgb(132, 116, 100), rgb(156, 140, 120), n)


def tex_settlement(x, y, sz):
    n = fbm(x, y, sz(20), 101)
    c = mix(rgb(176, 158, 120), rgb(194, 176, 136), n)
    gx, gy = np.mod(x, sz(7)), np.mod(y, sz(7))
    roof = (gx < sz(4.5)) & (gy < sz(3.5)) & (_hash(np.floor(x / sz(7)), np.floor(y / sz(7)), 103) < 0.55)
    return mix(c, rgb(150, 86, 62), roof * 0.75)


def terrain_colour(style, x, y, sz, k, dl):
    if style == S['sea']:
        return tex_sea(x, y, sz, dl)
    if style == S['lake']:
        return tex_lake(x, y, sz, dl)
    if style in CHANNEL:
        return tex_meadow(x, y, sz)
    if style == S['sand']:
        return tex_sand(x, y, sz)
    if style == S['marsh']:
        return tex_marsh(x, y, sz)
    if style == S['farm']:
        return tex_farm(x, y, sz)
    if style == S['dry']:
        return tex_steppe(x, y, sz, dry=True)
    if style == S['steppe']:
        return tex_steppe(x, y, sz)
    if style in (S['forest'], S['thicket']):
        return tex_forest_floor(x, y, sz)
    if style == S['hills']:
        return tex_hill_ground(x, y, sz)
    if style == S['mountain']:
        return tex_rock_ground(x, y, sz)
    if style == S['settlement']:
        return tex_settlement(x, y, sz)
    return np.broadcast_to(rgb(150, 150, 150), (len(x), 3)).copy()


# ── Datos compartidos con los procesos ──────────────────────────────────────

_G: dict = {}   # ids, lat, lon, style, nb (N×6, -1 = sin celda)


def _init_worker(shared):
    _G.update(shared)
    _G['px'] = {}


def _centres(zoom):
    if zoom not in _G['px']:
        _G['px'][zoom] = world_px(_G['lat'], _G['lon'], zoom)
    return _G['px'][zoom]


# ── Render de un tile ───────────────────────────────────────────────────────

def render_tile(job) -> bool:
    zoom, tx, ty, cand, out_dir, fmt = job
    ids, style, nb = _G['ids'], _G['style'], _G['nb']
    cx_all, cy_all = _centres(zoom)
    x0, y0 = tx * TILE_SIZE, ty * TILE_SIZE
    k = 2.0 ** (zoom - REF_ZOOM)
    sz = lambda v: max(1.6, v * k)

    # 1. Raster with the index of the cell under each pixel (only a starting guess)
    raster = Image.new('I', (TILE_SIZE, TILE_SIZE), -1)
    draw = ImageDraw.Draw(raster)
    for i in cand:
        bx, by = world_px(*zip(*h3.cell_to_boundary(ids[i])), zoom)
        draw.polygon(list(zip(bx - x0, by - y0)), fill=int(i))
    guess = np.array(raster, dtype=np.int64).ravel()
    have = guess >= 0
    if not have.any():
        return False

    ys_, xs_ = np.divmod(np.arange(TILE_SIZE * TILE_SIZE), TILE_SIZE)
    x = (xs_ + x0 + 0.5)[have].astype(np.float64)
    y = (ys_ + y0 + 0.5)[have].astype(np.float64)
    g = guess[have]

    # 2. Nearest and second-nearest centre among the cell and its neighbours;
    #    e = distance to the shared edge (Voronoi bisector) → grid line and transitions
    cand7 = np.concatenate([g[:, None], nb[g]], axis=1)
    valid = cand7 >= 0
    c7 = np.where(valid, cand7, 0)
    d2 = (x[:, None] - cx_all[c7]) ** 2 + (y[:, None] - cy_all[c7]) ** 2
    d2 = np.where(valid, d2, np.inf)
    order = np.argsort(d2, axis=1)[:, :2]
    rows = np.arange(len(x))
    n1 = cand7[rows, order[:, 0]]
    n2 = cand7[rows, order[:, 1]]
    da, db = d2[rows, order[:, 0]], d2[rows, order[:, 1]]
    has2 = np.isfinite(db)
    n2 = np.where(has2, n2, n1)
    sep = np.hypot(cx_all[n1] - cx_all[n2], cy_all[n1] - cy_all[n2])
    e = np.where(has2 & (sep > 0), (db - da) / (2 * np.maximum(sep, 1e-9)), 1e3)
    step = float(np.median(sep[has2])) if has2.any() else 80 * k

    t1 = style[n1]
    t2 = np.where(has2, style[n2], t1)
    land1 = ~np.isin(t1, list(WET))

    # 3. Distance from open water to the nearest land centre (two rings), for shallows/waves
    dl = np.full(len(x), 1e4)
    wm = np.isin(t1, list(OPEN_WATER))
    if wm.any():
        w1 = nb[n1[wm]]                                          # ring 1
        w2 = np.where(w1[:, :, None] >= 0, nb[np.maximum(w1, 0)], -1).reshape(len(w1), -1)
        ring = np.concatenate([n1[wm][:, None], w1, w2], axis=1)
        ok = ring >= 0
        rc = np.where(ok, ring, 0)
        is_land = ok & ~np.isin(style[rc], list(WET))
        dd = np.hypot(x[wm][:, None] - cx_all[rc], y[wm][:, None] - cy_all[rc])
        # Open sea with no land within two rings stays at a large finite distance
        dl[wm] = np.minimum(np.where(is_land, dd, np.inf).min(axis=1), 1e4) - step * 0.5

    # 4. Terrain textures, only where each terrain is present.
    #    Between land cells the terrain is looked up at a noise-warped position,
    #    so borders between terrains wander off the hex edge (the grid line,
    #    shoreline and rivers stay on the real cells).
    wamp = step * 0.8
    xw = x + (fbm(x, y, sz(44), 191, 3) - 0.5) * wamp
    yw = y + (fbm(x, y, sz(44), 193, 3) - 0.5) * wamp
    d2w = np.where(valid, (xw[:, None] - cx_all[c7]) ** 2 + (yw[:, None] - cy_all[c7]) ** 2, np.inf)
    ow = np.argsort(d2w, axis=1)[:, :2]
    n1w, n2w = cand7[rows, ow[:, 0]], cand7[rows, ow[:, 1]]
    dwa, dwb = d2w[rows, ow[:, 0]], d2w[rows, ow[:, 1]]
    has2w = np.isfinite(dwb)
    n2w = np.where(has2w, n2w, n1w)
    sepw = np.hypot(cx_all[n1w] - cx_all[n2w], cy_all[n1w] - cy_all[n2w])
    ew = np.where(has2w & (sepw > 0), (dwb - dwa) / (2 * np.maximum(sepw, 1e-9)), 1e3)
    use_w = land1 & ~np.isin(style[n1w], list(WET))
    tt1 = np.where(use_w, style[n1w], t1)
    tt2 = np.where(use_w, style[n2w], t2)

    present = np.unique(np.concatenate([tt1, tt2]))
    col = np.zeros((len(x), 3))
    other = np.zeros((len(x), 3))
    blend = (tt1 != tt2) & use_w & ~np.isin(tt2, list(WET))
    for t in present:
        m1, m2 = tt1 == t, blend & (tt2 == t)
        m = m1 | m2
        c = terrain_colour(int(t), x[m], y[m], sz, k, dl[m])
        col[m1] = c[m1[m]]
        other[m2] = c[m2[m]]

    # Soft transition into the neighbour terrain near the (warped) shared edge
    w = (1 - smooth(0, sz(9), ew)) * 0.5
    col = np.where(blend[:, None], mix(col, other, w), col)

    # 4b. Continuous relief and canopy, not bound to the hex (land only)
    field = _Field(cand7, valid, cand, cx_all, cy_all, step)
    no_canopy = list(WET | {S['sand'], S['settlement']})
    near = lambda vals: ((vals[field.c7] > 0) & valid).any(axis=1)
    relief = land1 & near(_G['mval'] + _G['hval'])
    if relief.any():
        col = _paint_relief(col, x, y, relief, field, sz)
    woods = ~np.isin(t1, no_canopy) & near(_G['fval'])
    if woods.any():
        col = _paint_forest(col, x, y, woods, field, sz)

    # 5. Shoreline: sand on the land side, foam on the water side
    coast_land = land1 & np.isin(t2, list(OPEN_WATER))
    coast_water = np.isin(t1, list(OPEN_WATER)) & ~np.isin(t2, list(WET))
    sandw = sz(5) * (0.7 + 0.6 * fbm(x, y, sz(20), 91))
    col = np.where(coast_land[:, None], mix(col, rgb(214, 196, 146), smooth(sandw, 0, e)), col)
    col = np.where(coast_water[:, None], mix(col, rgb(222, 228, 210), smooth(sz(2.2), 0, e) * 0.8), col)

    # 6. Rivers: organic water body inside river cells (channel for chains, lake for clusters)
    ch = np.isin(t1, list(CHANNEL))
    if ch.any():
        col = _draw_channels(col, x, y, n1, t2, ch, cand, step, sz, cx_all, cy_all)

    # 7. Paper grain and hex grid
    grain = fbm(x, y, sz(40), 1)
    col = col * (0.94 + 0.12 * grain[:, None])
    gline = smooth(1.35, 0.55, e)
    galpha = np.where(np.isin(t1, list(OPEN_WATER)), 0.16, 0.30) * min(1.0, k * 2)
    col = col * (1 - (gline * galpha)[:, None])

    img = np.empty((TILE_SIZE * TILE_SIZE, 3), dtype=np.uint8)
    img[:] = NO_DATA_RGB
    img[have] = np.clip(col, 0, 255).astype(np.uint8)
    out = Image.fromarray(img.reshape(TILE_SIZE, TILE_SIZE, 3), 'RGB')

    path = Path(out_dir) / str(zoom) / str(tx) / f'{ty}.{fmt}'
    path.parent.mkdir(parents=True, exist_ok=True)
    if fmt == 'webp':
        out.save(path, 'WEBP', quality=WEBP_QUALITY, method=4)
    else:
        out.save(path, 'PNG', optimize=True)
    return True


class _Field:
    """Smooth blend of per-cell values (forest density, mountain...).

    Compact kernel of radius ≈ one hex spacing: a cell contributes only within
    that distance, so the field is seamless across cells and tiles. It is 1 at
    a cell centre and 0.5 on an edge between a cell with the value and one
    without. Pixels use their 7 candidate cells; arbitrary points (tree
    centres) use every cell the tile knows about.
    """

    def __init__(self, cand7, valid, cand, cx_all, cy_all, step):
        self.c7 = np.where(valid, cand7, 0)
        self.valid = valid
        self.ccx, self.ccy = cx_all[self.c7], cy_all[self.c7]
        self.cand = np.asarray(cand)
        self.kcx, self.kcy = cx_all[self.cand], cy_all[self.cand]
        self.r2 = (1.05 * step) ** 2

    def weights(self, px, py, sel):
        d2 = (px[:, None] - self.ccx[sel]) ** 2 + (py[:, None] - self.ccy[sel]) ** 2
        w = np.clip(1 - d2 / self.r2, 0, 1) ** 2 * self.valid[sel]
        return w / np.maximum(w.sum(axis=1, keepdims=True), 1e-9)

    def value(self, w, vals, sel):
        return (w * vals[self.c7[sel]]).sum(axis=1)

    def at_points(self, qx, qy, vals):
        """Field at arbitrary points: cells found through a bucket grid of the
        tile's cells (bucket ≥ kernel radius, so 3×3 buckets hold every cell
        within reach)."""
        if not hasattr(self, '_tab'):
            bs = math.sqrt(self.r2)
            bx, by = np.floor(self.kcx / bs).astype(np.int64), np.floor(self.kcy / bs).astype(np.int64)
            self._b0 = (bx.min() - 1, by.min() - 1)
            self._bw = bx.max() - bx.min() + 3
            bh = by.max() - by.min() + 3
            key = (by - self._b0[1]) * self._bw + (bx - self._b0[0])
            order = np.argsort(key, kind='stable')
            ks = key[order]
            first = np.searchsorted(ks, ks)
            rank = np.arange(len(ks)) - first
            tab = np.full((self._bw * bh, int(rank.max()) + 1), -1, dtype=np.int64)
            tab[ks, rank] = order
            self._tab, self._bh, self._bs = tab, bh, bs
        bx = np.floor(qx / self._bs).astype(np.int64) - self._b0[0]
        by = np.floor(qy / self._bs).astype(np.int64) - self._b0[1]
        cols = []
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                ix, iy = bx + dx, by + dy
                ok = (ix >= 0) & (ix < self._bw) & (iy >= 0) & (iy < self._bh)
                k = np.where(ok, iy * self._bw + ix, 0)
                cols.append(np.where(ok[:, None], self._tab[k], -1))
        idx = np.concatenate(cols, axis=1)                      # local indexes into cand
        ok = idx >= 0
        li = np.where(ok, idx, 0)
        d2 = (qx[:, None] - self.kcx[li]) ** 2 + (qy[:, None] - self.kcy[li]) ** 2
        w = np.clip(1 - d2 / self.r2, 0, 1) ** 2 * ok
        return (w * vals[self.cand[li]]).sum(axis=1) / np.maximum(w.sum(axis=1), 1e-9)


def _ridged(wx, wy, sz):
    """Ridged multifractal (on already warped coordinates): crests that read as ranges."""
    v, amp, tot = 0.0, 1.0, 0.0
    for o in range(4):
        n = _vnoise(wx, wy, sz(52) / 2 ** o, 171 + o * 7)
        v = v + (1 - np.abs(2 * n - 1)) ** 2 * amp
        tot += amp
        amp *= 0.5
    return v / tot


def _paint_relief(col, x, y, sel, field, sz):
    """Continuous elevation from hills/mountain cells, shaded from the north-west.

    Mountain cells next to each other merge into one range, and the slopes run
    a little into the neighbouring cells as foothills.
    """
    px, py = x[sel], y[sel]
    w = field.weights(px, py, sel)
    hm, hh = field.value(w, _G['mval'], sel), field.value(w, _G['hval'], sel)
    wx = px + (fbm(px, py, sz(60), 161, 2) - 0.5) * sz(40)
    wy = py + (fbm(px, py, sz(60), 163, 2) - 0.5) * sz(40)

    def elev(dx, dy):
        # The cell fields and the warp vary slowly: reuse them for the offsets
        return hm * (0.25 + 0.75 * _ridged(wx + dx, wy + dy, sz)) + hh * 0.5 * fbm(px + dx, py + dy, sz(34), 151, 3)

    d = sz(1.5)
    e = elev(0, 0)
    gx = (elev(d, 0) - e) / d * sz(22)
    gy = (elev(0, d) - e) / d * sz(22)
    lit = np.clip(0.5 + (gx + gy) * 0.9, 0, 1)

    c = col[sel]
    # Rock shows through where the mountain field is strong; foothills keep their ground
    rock = rgb(128, 114, 100) + (fbm(px, py, sz(10), 167, 2)[:, None] - 0.5) * 22
    hmn = hm + (fbm(px, py, sz(28), 165, 3) - 0.5) * 0.9      # ragged rock line
    c = mix(c, rock, smooth(0.4, 0.6, hmn) * (0.5 + 0.5 * smooth(0.3, 0.7, e)))
    c = mix(c, rgb(170, 142, 98), smooth(0.25, 0.6, hh) * (1 - smooth(0.3, 0.7, hm)) * 0.35)
    snow = smooth(0.72, 0.9, e) * smooth(0.8, 0.98, hm)
    c = mix(c, rgb(226, 222, 212), snow * 0.6)
    amount = smooth(0.02, 0.3, hm + hh * 0.6)
    c = c * (1 + (lit - 0.5) * 0.7 * amount)[:, None]
    col[sel] = c
    return col


def _forest_density(qx, qy, f, mass, sz):
    """Cell density plus a ragged edge; clearings only inside large woods."""
    edge = (fbm(qx, qy, sz(30), 131, 3) - 0.5) * 0.9
    glade = smooth(0.66, 0.74, fbm(qx, qy, sz(80), 137, 3)) * 0.7
    return f + edge - glade * smooth(0.75, 0.95, mass)


def _paint_forest(col, x, y, sel, field, sz):
    """Canopy as a continuous field: ragged edges that spill into the
    neighbouring cells, clearings inside, scattered trees outside and
    per-tree colour and size variation."""
    fval = _G['fval']
    px, py = x[sel], y[sel]
    w = field.weights(px, py, sel)
    g = _forest_density(px, py, field.value(w, fval, sel), field.value(w, _G['fmass'], sel), sz)
    dense = field.value(w, _G['thk'], sel)
    floor = smooth(0.5, 0.58, g)
    c = mix(col[sel], rgb(46, 60, 40), floor * 0.85)

    # Trees: one jittered point per grid cell; a tree exists where the density
    # at its own centre passes the threshold, so edges are made of whole crowns.
    # Points are evaluated once on a small grid, then looked up per pixel.
    cell = sz(8.5)
    gx0, gy0 = np.floor(px / cell).astype(np.int64), np.floor(py / cell).astype(np.int64)
    ax, ay = gx0.min() - 1, gy0.min() - 1
    gxs = np.arange(ax, gx0.max() + 2)
    gys = np.arange(ay, gy0.max() + 2)
    GX, GY = np.meshgrid(gxs, gys)
    GX, GY = GX.ravel().astype(np.float64), GY.ravel().astype(np.float64)
    TX = (GX + 0.1 + 0.8 * _hash(GX, GY, 71)) * cell
    TY = (GY + 0.1 + 0.8 * _hash(GX, GY, 72)) * cell
    TID = _hash(GX, GY, 73)
    TR = sz(4.6) * (0.7 + 0.55 * _hash(GX, GY, 74))
    gt = _forest_density(TX, TY, field.at_points(TX, TY, fval), field.at_points(TX, TY, _G['fmass']), sz)
    ALIVE = (gt > 0.46) | ((gt > 0.2) & (TID < 0.08))
    nx = len(gxs)

    best = np.full(len(px), 1e9)
    bshadow = np.full(len(px), 1e9)
    bi = np.zeros(len(px), dtype=np.int64)
    off = sz(1.8)
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            i = (gy0 + dy - ay) * nx + (gx0 + dx - ax)
            alive = ALIVE[i]
            tx, ty, r = TX[i], TY[i], TR[i]
            dist = np.where(alive, np.hypot(px - tx, py - ty) / r, 1e9)   # < 1 inside the crown
            closer = dist < best
            best = np.where(closer, dist, best)
            bi = np.where(closer, i, bi)
            bshadow = np.minimum(bshadow, np.where(alive, np.hypot(px - tx - off, py - ty - off) / r, 1e9))
    bx, by, bid = TX[bi], TY[bi], TID[bi]

    shadow = smooth(1.05, 0.7, bshadow) * (1 - smooth(1.0, 0.85, best))
    c = mix(c, rgb(40, 50, 34), shadow * 0.55)

    crown = smooth(1.0, 0.82, best)
    region = fbm(px, py, sz(160), 139, 2)               # stands of darker or lighter species
    base = mix(rgb(78, 104, 60), rgb(56, 80, 52), smooth(0.4, 0.65, region))
    base = mix(base, rgb(48, 68, 46), np.clip(dense, 0, 1) * 0.8)
    olive = (bid > 0.82)[:, None]
    base = np.where(olive, mix(base, rgb(118, 124, 70), 0.55), base)
    base = base * (0.88 + 0.24 * bid)[:, None]
    lit = smooth(0.9, 0.1, np.hypot(px - bx + off * 0.8, py - by + off * 0.8) / np.maximum(sz(4.6), 1e-6))
    tree = mix(base * 0.82, base * 1.3, lit * 0.8)
    c = mix(c, tree, crown)
    col[sel] = c
    return col


def _draw_channels(col, x, y, n1, t2, ch, cand, step, sz, cx_all, cy_all):
    style, nb = _G['style'], _G['nb']
    # Segments: every link between adjacent channel cells, plus half-links into open water
    segs, bridges = [], []
    chan_cells = [i for i in cand if style[i] in CHANNEL]
    for i in chan_cells:
        p = (cx_all[i], cy_all[i])
        segs.append((*p, p[0] + 0.01, p[1]))
        dirs = []
        for j in nb[i]:
            if j < 0:
                continue
            q = (cx_all[j], cy_all[j])
            if style[j] in CHANNEL:
                dirs.append((q[0] - p[0], q[1] - p[1]))
                if j > i:
                    segs.append((*p, *q))
            elif style[j] in OPEN_WATER:
                segs.append((*p, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2))
        if style[i] == S['bridge']:
            # Channel direction: mean of the links, all flipped to the same half-plane
            v = [(a, b) if (a, b) > (0, 0) else (-a, -b) for a, b in dirs] or [(1.0, 0.0)]
            bridges.append((i, float(np.mean([a for a, _ in v])), float(np.mean([b for _, b in v]))))
    seg = np.array(segs)

    px, py = x[ch], y[ch]
    d = np.full(len(px), 1e9)
    for a in range(0, len(seg), 64):
        A = seg[a:a + 64]
        ax, ay, bx, by = A[:, 0], A[:, 1], A[:, 2], A[:, 3]
        abx, aby = bx - ax, by - ay
        t = np.clip(((px[:, None] - ax) * abx + (py[:, None] - ay) * aby) / (abx * abx + aby * aby + 1e-9), 0, 1)
        qx, qy = ax + abx * t, ay + aby * t
        d = np.minimum(d, np.hypot(px[:, None] - qx, py[:, None] - qy).min(axis=1))
    d = d + (fbm(px, py, sz(26), 95) - 0.5) * sz(16)
    # Channel cells next to open water open fully towards it so estuaries are continuous
    d = np.where(np.isin(t2[ch], list(OPEN_WATER)), d * 0.5, d)

    r = step * 0.33
    bank = smooth(r + sz(5), r, d)
    water = smooth(r, r - 1.2, d)
    c = col[ch]
    c = mix(c, rgb(150, 158, 104), bank * 0.6)
    wcol = rgb(70, 120, 134) + (fbm(px, py, sz(12), 97)[:, None] - 0.5) * 12
    c = mix(c, wcol, water)

    # Bridges: a stone deck across the channel
    for i, dx, dy in bridges:
        m = n1[ch] == i
        if not m.any():
            continue
        L = math.hypot(dx, dy) or 1.0
        ux, uy = dx / L, dy / L
        rx, ry = px[m] - cx_all[i], py[m] - cy_all[i]
        along, across = rx * ux + ry * uy, -rx * uy + ry * ux
        deck = (np.abs(along) < sz(6)) & (np.abs(across) < r * 1.25)
        edge = deck & (np.abs(along) > sz(4.6))
        cm = c[m]
        cm = np.where(deck[:, None], rgb(170, 156, 132), cm)
        cm = np.where(edge[:, None], rgb(98, 84, 66), cm)
        c[m] = cm
    col[ch] = c
    return col


# ── Orquestación ────────────────────────────────────────────────────────────

def build_shared(cells: list[tuple[str, str]]) -> dict:
    ids = [c for c, _ in cells]
    pos = {c: i for i, c in enumerate(ids)}
    lat = np.empty(len(ids))
    lon = np.empty(len(ids))
    nb = np.full((len(ids), 6), -1, dtype=np.int64)
    for i, c in enumerate(ids):
        lat[i], lon[i] = h3.cell_to_latlng(c)
        for j, n in enumerate(list(h3.grid_ring(c, 1))[:6]):
            nb[i, j] = pos.get(n, -1)
    style = np.array([S[TERRAIN_STYLE.get(t, 'farm')] for _, t in cells], dtype=np.int64)
    # Per-cell inputs of the continuous fields (forest density, thicket, mountain, hills)
    fval = np.where(style == S['forest'], 1.0, np.where(style == S['thicket'], 1.15, 0.0))
    thk = (style == S['thicket']).astype(np.float64)
    mval = (style == S['mountain']).astype(np.float64)
    hval = (style == S['hills']).astype(np.float64)
    # Share of forest in the cell and its ring: clearings only open in big woods
    fw = np.minimum(fval, 1.0)
    fmass = (fw + np.where(nb >= 0, fw[np.maximum(nb, 0)], 0).sum(axis=1)) / 7
    return {'ids': ids, 'lat': lat, 'lon': lon, 'nb': nb, 'style': style,
            'fval': fval, 'thk': thk, 'mval': mval, 'hval': hval, 'fmass': fmass}


def tile_jobs(shared, zoom, bbox, out_dir, fmt):
    x_min, y_max = lat_lon_to_tile(bbox['min_lat'], bbox['min_lon'], zoom)
    x_max, y_min = lat_lon_to_tile(bbox['max_lat'], bbox['max_lon'], zoom)
    cx, cy = world_px(shared['lat'], shared['lon'], zoom)
    tx0 = np.floor(cx / TILE_SIZE).astype(np.int64)
    ty0 = np.floor(cy / TILE_SIZE).astype(np.int64)
    index: dict = {}
    for i in range(len(tx0)):
        for dtx in (-1, 0, 1):
            for dty in (-1, 0, 1):
                index.setdefault((tx0[i] + dtx, ty0[i] + dty), []).append(i)
    for tx in range(x_min, x_max + 1):
        for ty in range(y_min, y_max + 1):
            cand = index.get((tx, ty))
            if cand:
                yield (zoom, tx, ty, np.array(cand, dtype=np.int64), str(out_dir), fmt)


def generate_tiles(cells, zooms, bbox, out_dir: Path, fmt: str, workers: int) -> None:
    print('Preparando vecindades H3...')
    shared = build_shared(cells)
    out_dir.mkdir(parents=True, exist_ok=True)
    total = 0
    ctx = mp.get_context('spawn')
    with ctx.Pool(workers, initializer=_init_worker, initargs=(shared,)) as pool:
        for zoom in zooms:
            jobs = list(tile_jobs(shared, zoom, bbox, out_dir, fmt))
            t0 = time.time()
            done = 0
            for ok in pool.imap_unordered(render_tile, jobs, chunksize=4):
                done += 1
                total += bool(ok)
                if done % 500 == 0:
                    print(f'    zoom {zoom}: {done}/{len(jobs)}')
            print(f'  zoom {zoom}: {len(jobs)} tiles en {time.time() - t0:.1f}s')
    (out_dir / 'meta.json').write_text(json.dumps({'format': fmt}), encoding='utf8')
    print(f'\nTotal: {total} tiles generados en {out_dir}')


def load_cells_from_db() -> list[tuple[str, str]]:
    import psycopg2
    from dotenv import dotenv_values
    env = dotenv_values(Path(__file__).parent.parent.parent / '.env')
    print('Conectando a la base de datos (localhost:5444)...')
    conn = psycopg2.connect(host='localhost', port=5444, dbname=env.get('DB_NAME'),
                            user=env.get('DB_USER'), password=env.get('DB_PASSWORD'))
    with conn.cursor() as cur:
        cur.execute("""
            SELECT m.h3_index, t.name
            FROM h3_map m
            JOIN terrain_types t ON m.terrain_type_id = t.terrain_type_id
        """)
        rows = cur.fetchall()
    conn.close()
    return [(h if isinstance(h, str) else h3.int_to_str(h), t) for h, t in rows]


def load_cells_from_file(path: str) -> list[tuple[str, str]]:
    cells = []
    for line in Path(path).read_text(encoding='utf8').splitlines():
        if line.strip():
            h, t = line.split(',', 1)
            cells.append((h.strip(), t.strip()))
    return cells


def main() -> None:
    parser = argparse.ArgumentParser(description='Genera tiles XYZ de terreno con estilo pintado')
    parser.add_argument('--min-zoom', type=int, default=ZOOM_LEVELS[0])
    parser.add_argument('--max-zoom', type=int, default=ZOOM_LEVELS[-1])
    parser.add_argument('--bbox', help='min_lat,min_lon,max_lat,max_lon (defecto: península)')
    parser.add_argument('--out', default=str(OUTPUT_DIR), help=f'Carpeta de salida (defecto: {OUTPUT_DIR})')
    parser.add_argument('--format', choices=['webp', 'png'], default='webp')
    parser.add_argument('--workers', type=int, default=max(1, (mp.cpu_count() or 2) - 1))
    parser.add_argument('--cells-file', help='CSV "h3,terreno" para generar sin base de datos')
    args = parser.parse_args()
    if args.min_zoom > args.max_zoom:
        parser.error('--min-zoom no puede ser mayor que --max-zoom')

    bbox = dict(BBOX)
    if args.bbox:
        a, b, c, d = (float(v) for v in args.bbox.split(','))
        bbox = {'min_lat': a, 'min_lon': b, 'max_lat': c, 'max_lon': d}

    cells = load_cells_from_file(args.cells_file) if args.cells_file else load_cells_from_db()
    print(f'Celdas cargadas: {len(cells)}')
    if not cells:
        print('AVISO: No se encontraron celdas.')
        return
    generate_tiles(cells, list(range(args.min_zoom, args.max_zoom + 1)), bbox,
                   Path(args.out), args.format, args.workers)


if __name__ == '__main__':
    main()
