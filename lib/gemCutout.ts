// The gem badge PNGs have an opaque white background and a grey drop shadow.
// For animations, flood-fill from the image border to clear both, leaving white
// areas inside the gem (e.g. Diamond facets) untouched.

const cache = new Map<string, Promise<string>>();

function clearBackground(px: Uint8ClampedArray, w: number, h: number) {
  const removed = new Uint8Array(w * h);
  const light = (i: number) => Math.min(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]);
  const neutral = (i: number) => Math.max(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]) - light(i) <= 4;
  const differs = (a: number, b: number, limit: number) =>
    Math.abs(px[a * 4] - px[b * 4]) > limit || Math.abs(px[a * 4 + 1] - px[b * 4 + 1]) > limit || Math.abs(px[a * 4 + 2] - px[b * 4 + 2]) > limit;
  // Pixels within 2px of a hard edge block the fill, sealing gaps in thin gem outlines.
  const nearEdge = (i: number) => {
    const x = i % w;
    const y = (i - x) / w;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < w && ny < h && differs(i, ny * w + nx, 14)) return true;
      }
    }
    return false;
  };

  const queue: number[] = [];
  const seed = (i: number) => {
    if (!removed[i] && light(i) > 235) {
      removed[i] = 1;
      queue.push(i);
    }
  };
  for (let x = 0; x < w; x++) {
    seed(x);
    seed((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    seed(y * w);
    seed(y * w + w - 1);
  }

  while (queue.length) {
    const i = queue.pop()!;
    const x = i % w;
    const y = (i - x) / w;
    const neighbours = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1];
    for (const n of neighbours) {
      if (n < 0 || removed[n]) continue;
      if (neutral(n) && !differs(i, n, 3) && (light(n) > 238 || !nearEdge(n))) {
        removed[n] = 1;
        queue.push(n);
      }
    }
  }

  for (let i = 0; i < w * h; i++) {
    if (removed[i]) {
      px[i * 4 + 3] = 0;
      continue;
    }
    const x = i % w;
    const y = (i - x) / w;
    const onEdge = (x > 0 && removed[i - 1]) || (x < w - 1 && removed[i + 1]) || (y > 0 && removed[i - w]) || (y < h - 1 && removed[i + w]);
    if (onEdge && neutral(i)) px[i * 4 + 3] = Math.max(0, Math.min(255, (255 - light(i)) * 4));
  }
}

export function gemCutout(src: string): Promise<string> {
  let pending = cache.get(src);
  if (!pending) {
    pending = new Promise<string>((resolve) => {
      let settled = false;
      const finish = (value: string) => {
        if (settled) return;
        settled = true;
        resolve(value);
      };
      const timer = window.setTimeout(() => finish(src), 2500);
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement("canvas");
          canvas.width = img.naturalWidth;
          canvas.height = img.naturalHeight;
          const ctx = canvas.getContext("2d", { willReadFrequently: true });
          if (!ctx) return finish(src);
          ctx.drawImage(img, 0, 0);
          const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
          clearBackground(data.data, canvas.width, canvas.height);
          ctx.putImageData(data, 0, 0);
          canvas.toBlob((blob) => {
            window.clearTimeout(timer);
            finish(blob ? URL.createObjectURL(blob) : src);
          }, "image/png");
        } catch {
          window.clearTimeout(timer);
          finish(src);
        }
      };
      img.onerror = () => {
        window.clearTimeout(timer);
        finish(src);
      };
      img.src = src;
    });
    cache.set(src, pending);
  }
  return pending;
}
