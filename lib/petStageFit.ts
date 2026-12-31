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

export function petStageFit(age = 0, sceneAge: number | "egg" = age) {
  const pet = PLACE[clampAge(age)] ?? PLACE[0];
  const footY = sceneAge === "egg" ? EGG_FOOT : (PLACE[clampAge(sceneAge)] ?? PLACE[0]).footY;
  const feetAfter = CANVAS - (CANVAS - FEET) * pet.scale;
  return {
    scale: String(pet.scale),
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

function onStage(age: number, [k, x, y]: FilmFit): FilmFit {
  const place = PLACE[clampAge(age)] ?? PLACE[0];
  const s = place.scale;
  const left = (CANVAS / 2) * (1 - s);
  const top = place.footY - FEET * s;
  return [s * k, left + s * x, top + s * y];
}

/** Transform (origin top left) that carries a level film from one age's spot to the next. */
export function petLevelTransform(artRoot: string, from: number, progress: number) {
  const age = Math.min(10, clampAge(from));
  let start: FilmFit;
  let end: FilmFit;
  if (artRoot === "/pets/ironclaw" || artRoot === "/pets/pinka" || artRoot === "/pets/venomax" || artRoot === "/pets/glimmer" || artRoot === "/pets/scouter" || artRoot === "/pets/ember") {
    const a = PLACE[age] ?? PLACE[0];
    const b = PLACE[age + 1] ?? PLACE[0];
    start = onStage(age, [1, 0, 0]);
    end = [start[0], start[1], start[2] + (b.footY - a.footY)];
  } else {
    const [first, last] = ZUMI_LEVEL_FIT[age] ?? [[1, 0, 0], [1, 0, 0]];
    start = onStage(age, first);
    end = onStage(age + 1, last);
  }
  const mix = (i: 0 | 1 | 2) => start[i] + (end[i] - start[i]) * progress;
  return `translate(${(mix(1) / CANVAS) * 100}%, ${(mix(2) / CANVAS) * 100}%) scale(${mix(0)})`;
}

export function petStageFitStyle(age = 0, sceneAge: number | "egg" = age) {
  const fit = petStageFit(age, sceneAge);
  return {
    ["--pet-scale" as string]: fit.scale,
    ["--pet-shift-y" as string]: fit.shiftY,
  };
}
