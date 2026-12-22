"""Clear the white canvas and grey shadow around each gem, leaving the stone itself."""
import os
from PIL import Image

OUT = os.path.join(os.path.dirname(__file__), "..", "public", "badges", "money")


def clear_background(px: bytearray, w: int, h: int) -> None:
    removed = bytearray(w * h)

    def light(i: int) -> int:
        o = i * 4
        return min(px[o], px[o + 1], px[o + 2])

    def differs(a: int, b: int, limit: int) -> bool:
        oa, ob = a * 4, b * 4
        return (
            abs(px[oa] - px[ob]) > limit
            or abs(px[oa + 1] - px[ob + 1]) > limit
            or abs(px[oa + 2] - px[ob + 2]) > limit
        )

    edge = bytearray(w * h)
    for y in range(h):
        for x in range(w):
            i = y * w + x
            if x + 1 < w and differs(i, i + 1, 14):
                edge[i] = edge[i + 1] = 1
            if y + 1 < h and differs(i, i + w, 14):
                edge[i] = edge[i + w] = 1
    near = bytearray(edge)
    for y in range(h):
        for x in range(w):
            if not edge[y * w + x]:
                continue
            for dy in range(-2, 3):
                yy = y + dy
                if yy < 0 or yy >= h:
                    continue
                row = yy * w
                for dx in range(-2, 3):
                    xx = x + dx
                    if 0 <= xx < w:
                        near[row + xx] = 1

    def neutral(i: int) -> bool:
        o = i * 4
        r, g, b = px[o], px[o + 1], px[o + 2]
        return max(r, g, b) - min(r, g, b) <= 4

    queue: list[int] = []

    def seed(i: int) -> None:
        if not removed[i] and light(i) > 235:
            removed[i] = 1
            queue.append(i)

    for x in range(w):
        seed(x)
        seed((h - 1) * w + x)
    for y in range(h):
        seed(y * w)
        seed(y * w + w - 1)

    while queue:
        i = queue.pop()
        x = i % w
        y = i // w
        neighbours = []
        if x > 0:
            neighbours.append(i - 1)
        if x + 1 < w:
            neighbours.append(i + 1)
        if y > 0:
            neighbours.append(i - w)
        if y + 1 < h:
            neighbours.append(i + w)
        for n in neighbours:
            if removed[n]:
                continue
            if neutral(n) and not differs(i, n, 3) and (light(n) > 238 or not near[n]):
                removed[n] = 1
                queue.append(n)

    for i in range(w * h):
        if removed[i]:
            px[i * 4 + 3] = 0
            continue
        x = i % w
        y = i // w
        on_edge = (
            (x > 0 and removed[i - 1])
            or (x + 1 < w and removed[i + 1])
            or (y > 0 and removed[i - w])
            or (y + 1 < h and removed[i + w])
        )
        if on_edge and neutral(i):
            px[i * 4 + 3] = max(0, min(255, (255 - light(i)) * 4))


def main() -> None:
    for name in sorted(os.listdir(OUT)):
        if not name.endswith(".png"):
            continue
        path = os.path.join(OUT, name)
        image = Image.open(path).convert("RGBA")
        px = bytearray(image.tobytes())
        clear_background(px, image.width, image.height)
        image = Image.frombytes("RGBA", image.size, bytes(px))
        image.save(path, "PNG", optimize=True)
        corner = image.getpixel((0, 0))
        center = image.getpixel((image.width // 2, image.height // 2))
        print(name, "corner", corner, "center", center)


if __name__ == "__main__":
    main()
