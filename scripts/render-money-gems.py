"""Photoreal catalog renders of the money-rank stones. Original artwork."""
import math
import os
from PIL import Image, ImageDraw, ImageFilter

SIZE = 768
OUT = r"C:\credit-platform\public\badges\money"
os.makedirs(OUT, exist_ok=True)


def mix(a, b, t):
    t = max(0.0, min(1.0, t))
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def centroid(pts):
    return (sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts))


def ray_hit(origin, angle, poly):
    ox, oy = origin
    dx, dy = math.cos(angle), math.sin(angle)
    best = None
    best_t = 1e18
    n = len(poly)
    for i in range(n):
        x1, y1 = poly[i]
        x2, y2 = poly[(i + 1) % n]
        ex, ey = x2 - x1, y2 - y1
        det = dx * ey - dy * ex
        if abs(det) < 1e-8:
            continue
        t = ((x1 - ox) * ey - (y1 - oy) * ex) / det
        u = ((x1 - ox) * dy - (y1 - oy) * dx) / det
        if t > 0.5 and 0 <= u <= 1 and t < best_t:
            best_t = t
            best = (ox + t * dx, oy + t * dy)
    return best


def scale_about(pt, c, s):
    return (c[0] + (pt[0] - c[0]) * s, c[1] + (pt[1] - c[1]) * s)


def ellipse(cx, cy, rx, ry, n=120):
    return [
        (cx + rx * math.cos(2 * math.pi * i / n), cy + ry * math.sin(2 * math.pi * i / n))
        for i in range(n)
    ]


def squircle(cx, cy, rx, ry, n=96, power=2.5):
    e = 2 / power
    pts = []
    for i in range(n):
        t = 2 * math.pi * i / n
        ct, st = math.cos(t), math.sin(t)
        x = rx * math.copysign(abs(ct) ** e, ct)
        y = ry * math.copysign(abs(st) ** e, st)
        pts.append((cx + x, cy + y))
    return pts


def heart(cx, cy, s, n=160):
    pts = []
    for i in range(n):
        t = 2 * math.pi * i / n
        x = 16 * math.sin(t) ** 3
        y = -(13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t))
        pts.append((cx + x * s, cy + y * s))
    return pts


def bezier(p0, p1, p2, p3, steps):
    pts = []
    for i in range(steps):
        t = i / steps
        u = 1 - t
        x = u**3 * p0[0] + 3 * u**2 * t * p1[0] + 3 * u * t**2 * p2[0] + t**3 * p3[0]
        y = u**3 * p0[1] + 3 * u**2 * t * p1[1] + 3 * u * t**2 * p2[1] + t**3 * p3[1]
        pts.append((x, y))
    return pts


def pear(cx, cy, s):
    top = (cx, cy - 1.2 * s)
    right = (cx + 0.78 * s, cy + 0.18 * s)
    bot = (cx, cy + 0.98 * s)
    left = (cx - 0.78 * s, cy + 0.18 * s)
    pts = []
    pts += bezier(top, (cx + 0.08 * s, cy - 0.55 * s), (cx + 0.95 * s, cy - 0.25 * s), right, 36)
    pts += bezier(right, (cx + 1.02 * s, cy + 0.72 * s), (cx + 0.42 * s, cy + 1.08 * s), bot, 28)
    pts += bezier(bot, (cx - 0.42 * s, cy + 1.08 * s), (cx - 1.02 * s, cy + 0.72 * s), left, 28)
    pts += bezier(left, (cx - 0.95 * s, cy - 0.25 * s), (cx - 0.08 * s, cy - 0.55 * s), top, 36)
    return pts


def triangle(cx, cy, r):
    raw = []
    for i in range(3):
        a = -math.pi / 2 + i * 2 * math.pi / 3
        raw.append((cx + r * math.cos(a), cy + r * math.sin(a) * 0.92))
    # clip the corners so it reads as a polished trilliant, not a paper triangle
    pts = []
    cut = 0.14
    for i in range(3):
        a = raw[i]
        b = raw[(i + 1) % 3]
        pts.append((a[0] * (1 - cut) + b[0] * cut, a[1] * (1 - cut) + b[1] * cut))
        pts.append((a[0] * cut + b[0] * (1 - cut), a[1] * cut + b[1] * (1 - cut)))
    return pts


def octagon(cx, cy, r, cut=0.32):
    h = r
    c = r * cut
    return [
        (cx - h + c, cy - h),
        (cx + h - c, cy - h),
        (cx + h, cy - h + c),
        (cx + h, cy + h - c),
        (cx + h - c, cy + h),
        (cx - h + c, cy + h),
        (cx - h, cy + h - c),
        (cx - h, cy - h + c),
    ]


def blank():
    return Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))


def stroke(draw, pts, color, width=2):
    draw.line(pts + [pts[0]], fill=color, width=width, joint="curve")


def finish(gem):
    """Pad a tight stone onto white with a soft ground shadow."""
    bbox = gem.getbbox()
    canvas = Image.new("RGBA", (SIZE, SIZE), (255, 255, 255, 255))
    if not bbox:
        return canvas
    pad = 36
    bw, bh = bbox[2] - bbox[0], bbox[3] - bbox[1]
    avail = SIZE - pad * 2
    scale = min(avail / bw, avail / bh)
    nw, nh = max(1, int(bw * scale)), max(1, int(bh * scale))
    crop = gem.crop(bbox).resize((nw, nh), Image.Resampling.LANCZOS)
    x = (SIZE - nw) // 2
    y = (SIZE - nh) // 2 + 8
    shadow = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    sd.ellipse((x + nw * 0.18, y + nh * 0.86, x + nw * 0.82, y + nh * 0.98), fill=(0, 0, 0, 70))
    shadow = shadow.filter(ImageFilter.GaussianBlur(10))
    canvas = Image.alpha_composite(canvas, shadow)
    canvas.alpha_composite(crop, (x, y))
    return canvas


def save(name, gem):
    img = finish(gem)
    path = os.path.join(OUT, name)
    img.convert("RGB").save(path, "PNG", optimize=True)
    print(name, img.size)


def draw_faceted(outline, body, flash, dark, bowtie=False, icy=False, iridescent=False):
    """Face-up brilliant: girdle, kites, star facets, and an octagonal table."""
    img = blank()
    draw = ImageDraw.Draw(img)
    c = centroid(outline)
    draw.polygon(outline, fill=body + (255,))
    n = 16
    step = 2 * math.pi / n
    angles = [-math.pi / 2 + step * i for i in range(n)]
    girdle = []
    for a in angles:
        hit = ray_hit(c, a, outline)
        girdle.append(hit if hit else (c[0] + math.cos(a) * 80, c[1] + math.sin(a) * 80))

    def at(i, frac):
        return scale_about(girdle[i % n], c, frac)

    fires = ((255, 70, 98), (36, 210, 150), (64, 156, 255), (190, 96, 255), (255, 150, 48))

    def tone(ang):
        if not iridescent:
            return body, flash, dark
        fire = fires[int((ang + math.pi) * 5) % len(fires)]
        return fire, mix(fire, (255, 255, 255), 0.4), mix(fire, (30, 12, 36), 0.25)

    def paint(pts, ang, role):
        body_c, flash_c, dark_c = tone(ang)
        light = math.cos(ang - (-2.35))
        if role == "girdle":
            col = mix(dark_c, body_c, 0.2 + 0.75 * max(0, light))
        elif role == "bezel":
            col = mix(dark_c, flash_c, 0.18 + 0.82 * max(0, light) ** 1.05)
        elif role == "star":
            col = mix(body_c, flash_c, 0.35 + 0.55 * max(0, light))
        else:
            col = mix(body_c, flash_c, 0.3)
        if icy and role in ("bezel", "star"):
            col = mix(col, (255, 255, 255), 0.55)
        if bowtie and role == "table":
            g = centroid(pts)
            if abs(g[0] - c[0]) > 40 and abs(g[1] - c[1]) < 34:
                col = mix(col, dark, 0.55)
        edge = mix(col, (0, 0, 0), 0.16 if not icy else 0.08)
        draw.polygon(pts, fill=col + (255,))
        stroke(draw, pts, edge + (230,), 1)

    for i in range(0, n, 2):
        ang = angles[i]
        sl = at(i - 1, 0.64)
        sr = at(i + 1, 0.64)
        # bezel kite from the table corner out to the girdle main
        paint([at(i, 0.46), sl, at(i, 1), sr], ang, "bezel")
        # upper girdle facets sit on top of the kite's outer half
        paint([at(i - 1, 1), at(i, 1), sl], ang - 0.2, "girdle")
        paint([at(i, 1), at(i + 1, 1), sr], ang + 0.2, "girdle")
        # star facet between table corners
        paint([at(i, 0.46), sr, at(i + 2, 0.46)], ang + step, "star")

    table = [at(i, 0.46) for i in range(0, n, 2)]
    inner = [at(i, 0.22) for i in range(0, n, 2)]
    for i in range(8):
        ang = angles[i * 2]
        quad = [table[i], table[(i + 1) % 8], inner[(i + 1) % 8], inner[i]]
        s = math.sin(4 * ang)
        body_c, flash_c, dark_c = tone(ang)
        if icy:
            col = (244, 250, 255) if s > 0 else (186, 198, 210)
        elif s > 0.35:
            col = flash_c
        elif s < -0.35:
            col = dark_c
        else:
            col = mix(body_c, flash_c, 0.25)
        if bowtie and i in (2, 6):
            col = mix(col, dark, 0.5)
        draw.polygon(quad, fill=col + (255,))
        stroke(draw, quad, mix(col, (0, 0, 0), 0.14) + (220,), 1)
    center = mix(body, flash, 0.45 if not icy else 0.8)
    draw.polygon(inner, fill=center + (255,))
    # one culet flash and one extinction, not a pinwheel
    draw.polygon([inner[7], inner[0], inner[1], scale_about(inner[0], c, 0.35)], fill=mix(flash, (255, 255, 255), 0.35) + (255,))
    draw.polygon([inner[3], inner[4], inner[5]], fill=dark + (255,))
    gloss = [girdle[i] for i in range(n) if -2.7 < angles[i] < -1.4]
    if len(gloss) > 2:
        draw.line(gloss, fill=(255, 255, 255, 170), width=3)
    stroke(draw, outline, mix(dark, (0, 0, 0), 0.25) + (255,), 2)
    return img


def draw_emerald(body, light, dark):
    """Square emerald cut: clipped corners and parallel step facets."""
    img = blank()
    draw = ImageDraw.Draw(img)
    cx, cy, r = SIZE / 2, SIZE / 2, 300
    layers = [1.0, 0.86, 0.70, 0.52]
    for i, s in enumerate(layers):
        outer = octagon(cx, cy, r * (layers[i - 1] if i else s), 0.30)
        inner = octagon(cx, cy, r * s, 0.30) if i else None
        if i == 0:
            draw.polygon(outer, fill=mix(body, dark, 0.15) + (255,))
            continue
        prev = octagon(cx, cy, r * layers[i - 1], 0.30)
        for k in range(8):
            n = (k + 1) % 8
            quad = [prev[k], prev[n], inner[n], inner[k]]
            # top faces catch light, bottom faces go dark, sides are windows
            if k in (0, 7):
                col = light
            elif k in (3, 4):
                col = dark
            elif k in (1, 2):
                col = mix(body, light, 0.35)
            else:
                col = mix(body, dark, 0.25)
            draw.polygon(quad, fill=col + (255,))
            stroke(draw, quad, mix(col, (0, 0, 0), 0.3) + (255,), 2)
    table = octagon(cx, cy, r * 0.52, 0.18)
    # hall of mirrors: horizontal bands across the table
    xs = [p[0] for p in table]
    ys = [p[1] for p in table]
    left, right = min(xs) + 8, max(xs) - 8
    top, bot = min(ys) + 6, max(ys) - 6
    bands = 7
    for b in range(bands):
        y0 = top + (bot - top) * b / bands
        y1 = top + (bot - top) * (b + 1) / bands
        if b % 2 == 0:
            col = mix(light, (255, 255, 255), 0.25 if b == 2 else 0.05)
        else:
            col = mix(body, dark, 0.45 if b in (1, 5) else 0.2)
        draw.rectangle((left, y0, right, y1), fill=col + (255,))
    stroke(draw, octagon(cx, cy, r, 0.30), mix(dark, (0, 0, 0), 0.35) + (255,), 2)
    return img


def cabochon(rx, ry, body, sheen, spec_strength, mottling=0.0, rim=(0, 0, 0)):
    img = blank()
    px = img.load()
    cx = cy = SIZE / 2
    for y in range(SIZE):
        for x in range(SIZE):
            nx = (x - cx) / rx
            ny = (y - cy) / ry
            d2 = nx * nx + ny * ny
            if d2 > 1:
                continue
            d = math.sqrt(d2)
            nz = math.sqrt(max(0.0, 1 - d2))
            # hemisphere normal
            ndotl = max(0.0, -nx * 0.42 - ny * 0.62 + nz * 0.68)
            spec = ndotl ** 26
            col = mix(mix(body, (0, 0, 0), 0.45), body, 0.25 + 0.75 * (ndotl ** 0.7))
            if mottling:
                nse = (
                    math.sin(x * 0.05) * math.sin(y * 0.04)
                    + 0.5 * math.sin(x * 0.11 + y * 0.07)
                )
                col = mix(col, mix(body, (0, 0, 0), 0.35), max(0, nse) * mottling)
                col = mix(col, mix(body, (230, 255, 220), 0.4), max(0, -nse) * mottling * 0.4)
            col = mix(col, sheen, spec * spec_strength)
            rim_t = max(0.0, (d - 0.9) / 0.1)
            col = mix(col, rim, rim_t * 0.85)
            px[x, y] = col + (255,)
    return img


def pear_gem(cx, cy, s, n=96):
    pts = []
    for i in range(n):
        t = -math.pi / 2 + 2 * math.pi * i / n
        u = (math.sin(t) + 1) / 2
        width = 0.28 + 0.72 * (u ** 0.8)
        x = math.cos(t) * s * 0.78 * width
        y = math.sin(t) * s
        pts.append((cx + x, cy + y * 0.9))
    return pts


def opal():
    """Pear of blended play-of-color, with no hard facet lines."""
    outline = pear_gem(SIZE / 2, SIZE / 2 + 8, 300)
    mask = Image.new("L", (SIZE, SIZE), 0)
    ImageDraw.Draw(mask).polygon(outline, fill=255)
    color = Image.new("RGBA", (SIZE, SIZE), (232, 226, 234, 255))
    spots = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    draw = ImageDraw.Draw(spots)
    cx, cy = SIZE / 2, SIZE / 2 + 8
    for (ox, oy), col, rw, rh in (
        ((0, -90), (70, 220, 180), 150, 120),
        ((80, -10), (80, 150, 255), 140, 110),
        ((-70, 10), (255, 90, 130), 130, 110),
        ((30, 100), (255, 160, 60), 150, 100),
        ((-20, 30), (190, 100, 255), 160, 130),
        ((10, -30), (255, 255, 255), 80, 60),
        ((-40, 120), (40, 190, 255), 120, 90),
    ):
        draw.ellipse((cx + ox - rw, cy + oy - rh, cx + ox + rw, cy + oy + rh), fill=col + (150,))
    spots = spots.filter(ImageFilter.GaussianBlur(36))
    color = Image.alpha_composite(color, spots)
    color = color.filter(ImageFilter.GaussianBlur(10))
    color.putalpha(mask)
    return color


def vnorm(v):
    length = math.sqrt(sum(x * x for x in v)) or 1
    return tuple(x / length for x in v)


def vcross(a, b):
    return (
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    )


def vdot(a, b):
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def vsub(a, b):
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def draw_crystal(img, base, direction, length, radius, color, tip_start=0.9, blunt=0.42):
    """Hexagonal prism plus a termination. direction is (x right, y up, z toward camera)."""
    draw = ImageDraw.Draw(img)
    axis = vnorm(direction)
    helper = (1, 0, 0) if abs(axis[0]) < 0.8 else (0, 1, 0)
    side = vnorm(vcross(axis, helper))
    binorm = vnorm(vcross(axis, side))
    light = vnorm((-0.35, 0.75, 0.55))

    def world(along, lx, lz):
        return (
            side[0] * lx + axis[0] * along + binorm[0] * lz,
            side[1] * lx + axis[1] * along + binorm[1] * lz,
            side[2] * lx + axis[2] * along + binorm[2] * lz,
        )

    def screen(p):
        sx = base[0] + (p[0] + p[2] * 0.25)
        sy = base[1] - (p[1] - p[2] * 0.08)
        return sx, sy

    angs = [i * math.pi / 3 + 0.18 for i in range(6)]

    def ring(along, rad):
        pts = []
        for a in angs:
            pts.append(world(along, math.cos(a) * rad, math.sin(a) * rad))
        return pts

    bot = ring(0, radius * 0.9)
    neck = ring(length * tip_start, radius)
    cap = ring(length, radius * blunt)
    faces = []
    for i in range(6):
        j = (i + 1) % 6
        side_pts = [bot[i], bot[j], neck[j], neck[i]]
        tip_pts = [neck[i], neck[j], cap[j], cap[i]]
        for pts, kind in ((side_pts, "side"), (tip_pts, "tip")):
            n = vnorm(vcross(vsub(pts[1], pts[0]), vsub(pts[2], pts[0])))
            depth = sum(p[2] for p in pts) / len(pts)
            faces.append((depth, pts, n, kind))
    cap_n = vnorm(vcross(vsub(cap[1], cap[0]), vsub(cap[2], cap[0])))
    faces.append((sum(p[2] for p in cap) / 6, cap, cap_n, "tip"))
    faces.sort(key=lambda f: f[0])
    for depth, pts, normal, kind in faces:
        ndotl = abs(vdot(normal, light))
        facing = abs(vdot(normal, (0, 0.15, 1)))
        col = mix(mix(color, (0, 0, 0), 0.42), color, 0.2 + 0.8 * ndotl)
        col = mix(col, (255, 255, 255), (0.08 if kind == "side" else 0.2) + 0.4 * facing * ndotl)
        edge = mix(col, (20, 8, 30), 0.25)
        sp = [screen(p) for p in pts]
        draw.polygon(sp, fill=col + (255,))
        stroke(draw, sp, edge + (255,), 1)
        if kind == "side" and facing > 0.55 and ndotl > 0.35:
            g0, g1 = sp[0], sp[1]
            mid = ((g0[0] + sp[3][0]) / 2, (g0[1] + sp[3][1]) / 2)
            draw.line([((g0[0] + g1[0]) / 2, (g0[1] + g1[1]) / 2), mid], fill=mix(color, (255, 255, 255), 0.75) + (160,), width=2)
    return img


def rosanite():
    img = blank()
    draw_crystal(img, (SIZE / 2, SIZE - 40), (0.12, 1, 0.08), 640, 118, (236, 146, 176))
    return img


def amethyst():
    img = blank()
    d = ImageDraw.Draw(img)
    d.ellipse((300, 470, 500, 580), fill=(96, 86, 70, 255))
    violet = (98, 32, 158)
    deep = (62, 16, 102)
    draw_crystal(img, (430, 500), (0.7, 0.55, -0.25), 200, 34, deep)
    draw_crystal(img, (400, 530), (0.05, 1, 0.02), 470, 78, violet)
    draw_crystal(img, (390, 490), (-0.35, 0.9, 0.35), 230, 40, (118, 58, 176))
    draw_crystal(img, (410, 510), (-1.05, 0.22, 0.4), 340, 52, violet)
    draw_crystal(img, (430, 500), (1.0, -0.08, 0.45), 280, 44, deep)
    draw_crystal(img, (380, 530), (-0.55, -0.85, 0.5), 180, 34, (84, 24, 140))
    return img


def onyx():
    """Polished black oval cabochon with one small window reflection."""
    img = blank()
    px = img.load()
    cx = cy = SIZE / 2
    rx, ry = 290, 200
    for y in range(SIZE):
        for x in range(SIZE):
            nx = (x - cx) / rx
            ny = (y - cy) / ry
            d2 = nx * nx + ny * ny
            if d2 > 1:
                continue
            d = math.sqrt(d2)
            nz = math.sqrt(max(0.0, 1 - d2))
            ndotl = max(0.0, -nx * 0.55 - ny * 0.75 + nz * 0.45)
            col = mix((1, 1, 2), (48, 48, 54), ndotl ** 1.15)
            rim = max(0.0, (d - 0.9) / 0.1) * max(0.0, -nx * 0.35 - ny * 0.8)
            col = mix(col, (150, 150, 156), rim * 0.55)
            # faded oval shine, soft at the edges
            dx = x - (cx + 28)
            dy = y - (cy - 42)
            ca, sa = math.cos(0.35), math.sin(0.35)
            lx = (dx * ca + dy * sa) / 46
            ly = (-dx * sa + dy * ca) / 18
            oval = lx * lx + ly * ly
            if oval < 1:
                col = mix(col, (236, 236, 240), ((1 - oval) ** 1.6) * 0.72)
            px[x, y] = col + (255,)
    return img


def jadeite():
    """Imperial jadeite cabochon: vivid green, glassy, soft color patches."""
    img = blank()
    cx = cy = SIZE / 2
    rx, ry = 250, 300
    field = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    fd = ImageDraw.Draw(field)
    fd.ellipse((cx - rx, cy - ry, cx + rx, cy + ry), fill=(0, 148, 78, 255))
    blot = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    bd = ImageDraw.Draw(blot)
    for (ox, oy), col, rw, rh in (
        ((-30, -40), (120, 230, 150), 130, 90),
        ((60, 20), (0, 96, 52), 150, 100),
        ((-50, 80), (40, 190, 100), 110, 80),
        ((40, -90), (0, 120, 64), 90, 70),
        ((10, 30), (170, 245, 190), 70, 50),
    ):
        bd.ellipse((cx + ox - rw, cy + oy - rh, cx + ox + rw, cy + oy + rh), fill=col + (150,))
    blot = blot.filter(ImageFilter.GaussianBlur(26))
    field = Image.alpha_composite(field, blot)
    src = field.load()
    px = img.load()
    for y in range(SIZE):
        for x in range(SIZE):
            nx = (x - cx) / rx
            ny = (y - cy) / ry
            d2 = nx * nx + ny * ny
            if d2 > 1 or src[x, y][3] == 0:
                continue
            d = math.sqrt(d2)
            nz = math.sqrt(max(0.0, 1 - d2))
            ndotl = max(0.0, -nx * 0.4 - ny * 0.55 + nz * 0.75)
            spec = ndotl ** 16
            col = mix(src[x, y][:3], (0, 40, 24), (1 - ndotl) * 0.35)
            col = mix(col, (230, 255, 236), spec * 0.75)
            col = mix(col, (0, 50, 30), max(0.0, (d - 0.9) / 0.1) * 0.55)
            px[x, y] = col + (255,)
    return img


def main():
    save("rosanite.png", rosanite())
    save("onyx.png", onyx())
    save("amethyst.png", amethyst())
    save(
        "topaz.png",
        draw_faceted(
            ellipse(SIZE / 2, SIZE / 2, 230, 310),
            body=(214, 132, 28),
            flash=(255, 214, 120),
            dark=(120, 58, 8),
            bowtie=True,
        ),
    )
    save(
        "sapphire.png",
        draw_faceted(
            squircle(SIZE / 2, SIZE / 2, 300, 250, power=3.4),
            body=(14, 42, 150),
            flash=(150, 196, 255),
            dark=(4, 10, 50),
        ),
    )
    save(
        "emerald.png",
        draw_faceted(
            octagon(SIZE / 2, SIZE / 2, 280, 0.32),
            body=(24, 122, 74),
            flash=(176, 236, 196),
            dark=(6, 58, 34),
        ),
    )
    save(
        "ruby.png",
        draw_faceted(
            heart(SIZE / 2, SIZE / 2 + 20, 16.5),
            body=(176, 12, 48),
            flash=(255, 170, 190),
            dark=(70, 0, 18),
        ),
    )
    save("opal.png", opal())
    save(
        "tanzanite.png",
        draw_faceted(
            triangle(SIZE / 2, SIZE / 2 + 16, 320),
            body=(92, 28, 180),
            flash=(214, 170, 255),
            dark=(36, 8, 78),
        ),
    )
    save(
        "diamond.png",
        draw_faceted(
            ellipse(SIZE / 2, SIZE / 2, 300, 300),
            body=(226, 236, 244),
            flash=(255, 255, 255),
            dark=(150, 168, 184),
            icy=True,
        ),
    )
    save("jade.png", jadeite())
    print("done")


if __name__ == "__main__":
    import sys

    only = sys.argv[1:]
    if not only:
        main()
    else:
        made = {
            "rosanite": rosanite,
            "onyx": onyx,
            "opal": opal,
            "tanzanite": lambda: draw_faceted(
                triangle(SIZE / 2, SIZE / 2 + 16, 320),
                body=(92, 28, 180),
                flash=(214, 170, 255),
                dark=(36, 8, 78),
            ),
            "diamond": lambda: draw_faceted(
                ellipse(SIZE / 2, SIZE / 2, 300, 300),
                body=(226, 236, 244),
                flash=(255, 255, 255),
                dark=(150, 168, 184),
                icy=True,
            ),
            "amethyst": amethyst,
            "emerald": lambda: draw_faceted(
                octagon(SIZE / 2, SIZE / 2, 280, 0.32),
                body=(24, 122, 74),
                flash=(176, 236, 196),
                dark=(6, 58, 34),
            ),
            "jade": jadeite,
        }
        for name in only:
            save(f"{name}.png", made[name]())
