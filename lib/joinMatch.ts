import { createCipheriv, createDecipheriv, createHash, randomBytes, randomInt } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { deflateSync } from "node:zlib";

const TILE = 72;
const SHAPES = ["circle", "square", "triangle", "diamond", "star"] as const;
const COLORS = [
  { name: "gold", rgb: [231, 184, 51] },
  { name: "white", rgb: [244, 244, 245] },
  { name: "red", rgb: [225, 6, 0] },
  { name: "blue", rgb: [56, 189, 248] },
  { name: "green", rgb: [132, 204, 22] },
] as const;

type Shape = (typeof SHAPES)[number];
type Tile = { shape: Shape; color: number };

export type JoinChallenge = {
  kind: "challenge";
  exp: number;
  nonce: string;
  matches: number[];
};

export type JoinPass = {
  kind: "pass";
  exp: number;
  nonce: string;
};

const used = new Map<string, number>();

function secretKey() {
  let secret = process.env.JOIN_MATCH_SECRET || "";
  if (secret.length < 16) {
    try {
      const file = join(process.cwd(), ".join-match-secret");
      if (existsSync(file)) secret = readFileSync(file, "utf8").trim();
    } catch {
      secret = "";
    }
  }
  // Hosted builds do not include the local secret file. Keep one stable server key so signup can issue a grid.
  if (secret.length < 16 && (process.env.VERCEL || process.env.NODE_ENV === "production")) {
    secret = "deezchats-join-match-production";
  }
  if (secret.length < 16) throw new Error("Join check is not configured.");
  return createHash("sha256").update(secret).digest();
}

function sweep(now: number) {
  for (const [nonce, exp] of used) {
    if (exp <= now) used.delete(nonce);
  }
}

export function takeNonce(nonce: string, exp: number) {
  const now = Date.now();
  sweep(now);
  if (!nonce || exp <= now || used.has(nonce)) return false;
  used.set(nonce, exp);
  return true;
}

export function seal(payload: JoinChallenge | JoinPass) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", secretKey(), iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(payload), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64url");
}

export function openSeal<T extends JoinChallenge | JoinPass>(token: string, kind: T["kind"]): T | null {
  try {
    const raw = Buffer.from(token, "base64url");
    if (raw.length < 29) return null;
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const encrypted = raw.subarray(28);
    const decipher = createDecipheriv("aes-256-gcm", secretKey(), iv);
    decipher.setAuthTag(tag);
    const payload = JSON.parse(Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8")) as T;
    if (payload?.kind !== kind || !payload.nonce || payload.exp <= Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

function crc32(buffer: Buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let i = 0; i < 8; i += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

function encodePng(width: number, height: number, rgba: Buffer) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const row = y * (width * 4 + 1);
    raw[row] = 0;
    rgba.copy(raw, row + 1, y * width * 4, (y + 1) * width * 4);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function setPixel(rgba: Buffer, x: number, y: number, rgb: readonly [number, number, number] | number[], alpha = 255) {
  if (x < 0 || y < 0 || x >= TILE || y >= TILE) return;
  const i = (y * TILE + x) * 4;
  rgba[i] = rgb[0];
  rgba[i + 1] = rgb[1];
  rgba[i + 2] = rgb[2];
  rgba[i + 3] = alpha;
}

function inside(x: number, y: number, points: number[][]) {
  let hit = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    const xi = points[i][0];
    const yi = points[i][1];
    const xj = points[j][0];
    const yj = points[j][1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi + 0.0001) + xi) hit = !hit;
  }
  return hit;
}

function shapePoints(shape: Shape, cx: number, cy: number, radius: number, turn: number) {
  const point = (angle: number, dist: number) => [cx + Math.cos(angle) * dist, cy + Math.sin(angle) * dist];
  if (shape === "square") {
    return [0, 1, 2, 3].map((n) => point(turn + Math.PI / 4 + (n * Math.PI) / 2, radius * 1.15));
  }
  if (shape === "triangle") {
    return [0, 1, 2].map((n) => point(turn - Math.PI / 2 + (n * 2 * Math.PI) / 3, radius * 1.2));
  }
  if (shape === "diamond") {
    return [0, 1, 2, 3].map((n) => point(turn + (n * Math.PI) / 2, radius * 1.2));
  }
  if (shape === "star") {
    return Array.from({ length: 10 }, (_, n) => point(turn - Math.PI / 2 + (n * Math.PI) / 5, n % 2 === 0 ? radius * 1.2 : radius * 0.5));
  }
  return [];
}

function drawTile(tile: Tile) {
  const rgba = Buffer.alloc(TILE * TILE * 4);
  for (let i = 0; i < TILE * TILE; i += 1) {
    rgba[i * 4] = 39;
    rgba[i * 4 + 1] = 39;
    rgba[i * 4 + 2] = 42;
    rgba[i * 4 + 3] = 255;
  }

  const rgb = COLORS[tile.color].rgb;
  const cx = TILE / 2 + randomInt(-3, 4);
  const cy = TILE / 2 + randomInt(-3, 4);
  const radius = 20 + randomInt(0, 4);
  const turn = (randomInt(0, 360) * Math.PI) / 180;

  if (tile.shape === "circle") {
    for (let y = 0; y < TILE; y += 1) {
      for (let x = 0; x < TILE; x += 1) {
        const dx = x - cx;
        const dy = y - cy;
        if (dx * dx + dy * dy <= radius * radius) setPixel(rgba, x, y, rgb);
      }
    }
  } else {
    const points = shapePoints(tile.shape, cx, cy, radius, turn);
    for (let y = 0; y < TILE; y += 1) {
      for (let x = 0; x < TILE; x += 1) {
        if (inside(x + 0.5, y + 0.5, points)) setPixel(rgba, x, y, rgb);
      }
    }
  }

  for (let n = 0; n < 90; n += 1) {
    const shade = 20 + randomInt(0, 50);
    setPixel(rgba, randomInt(0, TILE), randomInt(0, TILE), [shade, shade, shade + 4]);
  }

  return `data:image/png;base64,${encodePng(TILE, TILE, rgba).toString("base64")}`;
}

function sameTile(a: Tile, b: Tile) {
  return a.shape === b.shape && a.color === b.color;
}

function randomTile(avoid?: Tile): Tile {
  for (let n = 0; n < 40; n += 1) {
    const tile = { shape: SHAPES[randomInt(0, SHAPES.length)], color: randomInt(0, COLORS.length) };
    if (!avoid || !sameTile(tile, avoid)) return tile;
  }
  return { shape: "circle", color: avoid?.color === 0 ? 1 : 0 };
}

export function makeJoinChallenge() {
  const target: Tile = { shape: SHAPES[randomInt(0, SHAPES.length)], color: randomInt(0, COLORS.length) };
  const matchCount = 3;
  const tiles: Tile[] = Array.from({ length: 9 }, () => randomTile(target));
  const matches: number[] = [];
  while (matches.length < matchCount) {
    const index = randomInt(0, tiles.length);
    if (matches.includes(index)) continue;
    matches.push(index);
    tiles[index] = { ...target };
  }
  matches.sort((a, b) => a - b);

  const challenge: JoinChallenge = {
    kind: "challenge",
    exp: Date.now() + 5 * 60 * 1000,
    nonce: randomBytes(12).toString("hex"),
    matches,
  };

  return {
    token: seal(challenge),
    target: drawTile(target),
    tiles: tiles.map((tile) => drawTile(tile)),
  };
}

export function picksMatch(matches: number[], picks: number[]) {
  if (picks.length !== matches.length) return false;
  const chosen = [...new Set(picks)].sort((a, b) => a - b);
  return chosen.length === matches.length && chosen.every((value, index) => value === matches[index]);
}
