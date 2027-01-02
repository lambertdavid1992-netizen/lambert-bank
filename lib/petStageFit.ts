const CANVAS = 512;
const FEET = 494;
export const PET_STAGE_VERSION = "20261228";

export function petStageSrc(age: number | "egg" = 0) {
  if (age === "egg") return `/pets/stages/egg.jpg?v=${PET_STAGE_VERSION}`;
  const stage = Math.max(0, Math.min(11, Math.floor(age)));
  return `/pets/stages/${stage}.jpg?v=${PET_STAGE_VERSION}`;
}

type StagePlace = { scale: number; footY: number };

const PLACE: Record<number, StagePlace> = {
  0: { scale: 1, footY: 380 },
  1: { scale: 0.97, footY: 400 },
  2: { scale: 1, footY: 358 },
  3: { scale: 1, footY: 384 },
  4: { scale: 0.908, footY: 420 },
  5: { scale: 0.75, footY: 370 },
  6: { scale: 0.676, footY: 367 },
  7: { scale: 0.553, footY: 306 },
  8: { scale: 0.507, footY: 328 },
  9: { scale: 0.504, footY: 330 },
  10: { scale: 0.466, footY: 314 },
  11: { scale: 0.456, footY: 355 },
};

const EGG_FOOT = 358;

function clampAge(age = 0) {
  return Math.max(0, Math.min(11, Math.floor(age)));
}

/** Height every pet stands at each age, in 512-canvas pixels. */
const PET_HEIGHT = [137, 147, 175, 211, 243, 273, 321, 349, 385, 431, 469, 489];

/** Measured heights of the art that differs from PET_HEIGHT. */
const ART_HEIGHT: Record<string, readonly number[]> = {
  "/pets": [135, 143, 149, 192, 224, 253, 311, 344, 381, 428, 473, 493],
  "/pets/pinka": [129, 140, 143, 178, 215, 243, 295, 323, 359, 421, 452, 453],
  "/pets/ember": [137, 147, 175, 211, 243, 273, 321, 349, 385, 431, 407, 489],
};

/** Scale that brings one pet's art at an age to the shared height. */
export function petSizeFit(artRoot: string | undefined, age: number) {
  const stage = clampAge(age);
  const height = artRoot ? ART_HEIGHT[artRoot]?.[stage] : undefined;
  if (!height) return 1;
  const fit = PET_HEIGHT[stage] / height;
  return Math.abs(fit - 1) < 0.02 ? 1 : fit;
}

export function petStageFit(age = 0, sceneAge: number | "egg" = age, artRoot?: string) {
  const scale = (PLACE[clampAge(age)] ?? PLACE[0]).scale * petSizeFit(artRoot, age);
  const footY = sceneAge === "egg" ? EGG_FOOT : (PLACE[clampAge(sceneAge)] ?? PLACE[0]).footY;
  const feetAfter = CANVAS - (CANVAS - FEET) * scale;
  return {
    scale: String(scale),
    shiftY: `${((footY - feetAfter) / CANVAS) * 100}%`,
  };
}

export function petStageFootTop(sceneAge = 0) {
  return (PLACE[clampAge(sceneAge)] ?? PLACE[0]).footY / CANVAS;
}

function levelTime(video: HTMLVideoElement) {
  const length = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 3.04;
  return video.ended ? 1 : video.currentTime / length;
}

function ease(value: number) {
  const u = Math.max(0, Math.min(1, value));
  return u * u * (3 - 2 * u);
}

/** Eased 0..1 progress of a level-up film, matching the growth baked into Iron Claw's films. */
export function petLevelProgress(video: HTMLVideoElement | null) {
  if (!video) return 0;
  return ease((levelTime(video) - 0.15) / 0.7);
}

/** 0..1 handoff from the end of a level-up film to the next age's idle. */
export function petLevelHandoff(video: HTMLVideoElement | null) {
  if (!video) return 0;
  return ease((levelTime(video) - 0.84) / 0.14);
}

/** Foot position between two stages, in 512-canvas pixels. */
export function petStageFootBetween(from: number, to: number, progress: number) {
  const a = (PLACE[clampAge(from)] ?? PLACE[0]).footY;
  const b = (PLACE[clampAge(to)] ?? PLACE[0]).footY;
  return a + (b - a) * progress;
}

/** [scale, x, y] in 512-canvas pixels that lines a level film frame up with an idle pose. */
type FilmFit = readonly [number, number, number];
type LevelFit = readonly [FilmFit, FilmFit];

const ZUMI_LEVEL_FIT: readonly LevelFit[] = [
  [[1, 0, 0], [1.1179, -26.8, -51.1]],
  [[1, 0, 0], [1.0322, -3.8, -16.8]],
  [[1, 0, 0], [1.2574, -68.3, -130.4]],
  [[1, 0, 0], [1.1367, -37.5, -70.7]],
  [[1, 0, 0], [1.1241, -17.5, -58.9]],
  [[1, 0, 0], [1.2046, -66.5, -106.5]],
  [[1, 0, 0], [1.0897, -34.3, -46.6]],
  [[1, 0, 0], [1.1068, -27.2, -53.6]],
  [[1, 0, 0], [1.1146, -21.2, -57.1]],
  [[1, 0, 0], [1.0786, -15.7, -43.0]],
  [[1, 0, 0], [1.0245, -15.6, -16.9]],
];

function onStage(age: number, [k, x, y]: FilmFit, artRoot: string): FilmFit {
  const place = PLACE[clampAge(age)] ?? PLACE[0];
  const s = place.scale * petSizeFit(artRoot, age);
  const left = (CANVAS / 2) * (1 - s);
  const top = place.footY - FEET * s;
  return [s * k, left + s * x, top + s * y];
}

const toTransform = ([s, x, y]: FilmFit) => `translate(${(x / CANVAS) * 100}%, ${(y / CANVAS) * 100}%) scale(${s})`;

/** Height every egg stands, in 512-canvas pixels. */
const EGG_HEIGHT = 155;
export const PET_EGG_SPAN = { top: (EGG_FOOT - EGG_HEIGHT) / CANVAS, foot: EGG_FOOT / CANVAS };

/** [frame, height, foot] keys of each 24fps hatch film; the last key hands over to the hatchling. */
const EGG_KEYS: Record<string, readonly (readonly [number, number, number])[]> = {
  "/pets": [[0, 158, 492], [38, 158, 492], [46, 0, 0]],
  "/pets/pinka": [[0, 117, 489], [36, 117, 489], [46, 0, 0]],
  "/pets/ironclaw": [[0, 151, 496], [30, 151, 496], [40, 0, 0]],
  "/pets/venomax": [[0, 235, 544], [28, 235, 544], [29, 207, 529], [30, 178, 512], [31, 0, 0]],
  "/pets/glimmer": [[0, 192, 517], [1, 192, 517], [2, 134, 492], [31, 134, 492], [40, 0, 0]],
  "/pets/scouter": [[0, 165, 500], [23, 165, 500], [32, 0, 0]],
  "/pets/ember": [[0, 105, 471], [22, 105, 471], [23, 115, 473], [24, 128, 479], [25, 142, 486], [27, 0, 0]],
};

/** Transform (origin top left) that shows every egg at one size and ends on the hatchling's size. */
export function petHatchTransform(artRoot: string, seconds = 0) {
  const pet = petSizeFit(artRoot, 0);
  const end: FilmFit = [pet, (CANVAS / 2) * (1 - pet), EGG_FOOT - FEET * pet];
  const keys = EGG_KEYS[artRoot];
  if (!keys) return toTransform(end);
  const at = ([, height, foot]: readonly [number, number, number]): FilmFit => {
    if (!height) return end;
    const s = EGG_HEIGHT / height;
    return [s, (CANVAS / 2) * (1 - s), EGG_FOOT - foot * s];
  };
  const frame = seconds * 24;
  for (let i = 1; i < keys.length; i += 1) {
    const [from] = keys[i - 1];
    const [to] = keys[i];
    if (frame >= to) continue;
    const a = at(keys[i - 1]);
    const b = at(keys[i]);
    const t = to - from <= 1 ? 0 : ease((frame - from) / (to - from));
    return toTransform([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
  }
  return toTransform(end);
}

/** Transform (origin top left) that carries a level film from one age's spot to the next. */
export function petLevelTransform(artRoot: string, from: number, progress: number) {
  const age = Math.min(10, clampAge(from));
  let start: FilmFit;
  let end: FilmFit;
  if (artRoot === "/pets/ironclaw" || artRoot === "/pets/pinka" || artRoot === "/pets/venomax" || artRoot === "/pets/glimmer" || artRoot === "/pets/scouter" || artRoot === "/pets/ember") {
    const b = PLACE[age + 1] ?? PLACE[0];
    start = onStage(age, [1, 0, 0], artRoot);
    // The growth is baked into the film, so carry the next age's correction relative to this one.
    const grow = start[0] * (petSizeFit(artRoot, age + 1) / petSizeFit(artRoot, age));
    end = [grow, (CANVAS / 2) * (1 - grow), b.footY - FEET * grow];
  } else {
    const [first, last] = ZUMI_LEVEL_FIT[age] ?? [[1, 0, 0], [1, 0, 0]];
    start = onStage(age, first, artRoot);
    end = onStage(age + 1, last, artRoot);
  }
  const mix = (i: 0 | 1 | 2) => start[i] + (end[i] - start[i]) * progress;
  return toTransform([mix(0), mix(1), mix(2)]);
}

export function petStageFitStyle(age = 0, sceneAge: number | "egg" = age, artRoot?: string) {
  const fit = petStageFit(age, sceneAge, artRoot);
  return {
    ["--pet-scale" as string]: fit.scale,
    ["--pet-shift-y" as string]: fit.shiftY,
  };
}
