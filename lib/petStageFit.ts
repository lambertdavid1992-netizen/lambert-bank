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

export function petStageFitStyle(age = 0, sceneAge: number | "egg" = age) {
  const fit = petStageFit(age, sceneAge);
  return {
    ["--pet-scale" as string]: fit.scale,
    ["--pet-shift-y" as string]: fit.shiftY,
  };
}
