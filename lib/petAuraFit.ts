import { petStageFit } from "@/lib/petStageFit";

type AuraBox = { w: number; h: number; cx: number; cy: number };

const CANVAS = 512;
const LARGER = 1.2;
const AURA_FILE: Record<string, string> = {
  Nature: "nature",
  Aqua: "aqua",
  Shadow: "shadow",
  Violet: "shadow",
  Inferno: "inferno",
  Volt: "volt",
  Secret: "secret",
  Rainbow: "rainbow",
  King: "nature",
};

const PET_BOX: Record<number, AuraBox> = {
  0: { w: 115, h: 136, cx: 255.5, cy: 426.0 },
  1: { w: 132, h: 144, cx: 256.0, cy: 422.0 },
  2: { w: 120, h: 150, cx: 256.0, cy: 419.0 },
  3: { w: 156, h: 193, cx: 256.0, cy: 397.5 },
  4: { w: 179, h: 225, cx: 255.5, cy: 381.5 },
  5: { w: 202, h: 254, cx: 256.0, cy: 367.0 },
  6: { w: 240, h: 312, cx: 256.0, cy: 338.0 },
  7: { w: 294, h: 345, cx: 256.0, cy: 321.5 },
  8: { w: 326, h: 382, cx: 256.0, cy: 303.0 },
  9: { w: 376, h: 429, cx: 256.0, cy: 279.5 },
  10: { w: 424, h: 474, cx: 256.0, cy: 257.0 },
  11: { w: 482, h: 494, cx: 256.0, cy: 247.0 },
};

const AURA_BOX: Record<string, AuraBox> = {
  "0/nature": { w: 143, h: 142, cx: 254.5, cy: 411.0 },
  "1/nature": { w: 162, h: 167, cx: 256.0, cy: 402.5 },
  "2/nature": { w: 175, h: 176, cx: 254.5, cy: 397.0 },
  "3/nature": { w: 224, h: 237, cx: 256.0, cy: 369.5 },
  "4/nature": { w: 251, h: 260, cx: 252.5, cy: 357.0 },
  "5/nature": { w: 292, h: 303, cx: 251.0, cy: 334.5 },
  "6/nature": { w: 356, h: 387, cx: 255.0, cy: 290.5 },
  "7/nature": { w: 408, h: 424, cx: 256.0, cy: 271.0 },
  "8/nature": { w: 450, h: 464, cx: 258.0, cy: 250.0 },
  "9/nature": { w: 466, h: 490, cx: 253.0, cy: 254.0 },
  "10/nature": { w: 388, h: 489, cx: 256.0, cy: 253.5 },
  "11/nature": { w: 398, h: 454, cx: 256.0, cy: 261.0 },
  "0/aqua": { w: 170, h: 171, cx: 256.0, cy: 405.5 },
  "1/aqua": { w: 179, h: 180, cx: 255.5, cy: 401.0 },
  "2/aqua": { w: 141, h: 156, cx: 251.5, cy: 397.0 },
  "3/aqua": { w: 212, h: 213, cx: 254.0, cy: 371.5 },
  "4/aqua": { w: 273, h: 273, cx: 257.5, cy: 348.5 },
  "5/aqua": { w: 304, h: 303, cx: 255.0, cy: 329.5 },
  "6/aqua": { w: 386, h: 386, cx: 256.0, cy: 292.0 },
  "7/aqua": { w: 389, h: 389, cx: 255.5, cy: 273.5 },
  "8/aqua": { w: 446, h: 443, cx: 258.0, cy: 246.5 },
  "9/aqua": { w: 475, h: 478, cx: 256.5, cy: 254.0 },
  "10/aqua": { w: 461, h: 466, cx: 255.5, cy: 253.0 },
  "11/aqua": { w: 463, h: 469, cx: 260.5, cy: 256.5 },
  "0/shadow": { w: 148, h: 148, cx: 256.0, cy: 406.0 },
  "1/shadow": { w: 170, h: 168, cx: 254.0, cy: 401.0 },
  "2/shadow": { w: 183, h: 176, cx: 253.5, cy: 394.0 },
  "3/shadow": { w: 230, h: 220, cx: 249.0, cy: 366.0 },
  "4/shadow": { w: 252, h: 248, cx: 256.0, cy: 351.0 },
  "5/shadow": { w: 298, h: 317, cx: 257.0, cy: 329.5 },
  "6/shadow": { w: 371, h: 377, cx: 252.5, cy: 292.5 },
  "7/shadow": { w: 366, h: 385, cx: 245.0, cy: 263.5 },
  "8/shadow": { w: 427, h: 466, cx: 258.5, cy: 245.0 },
  "9/shadow": { w: 400, h: 453, cx: 242.0, cy: 248.5 },
  "10/shadow": { w: 383, h: 455, cx: 247.5, cy: 242.5 },
  "11/shadow": { w: 362, h: 431, cx: 251.0, cy: 259.5 },
  "0/inferno": { w: 167, h: 164, cx: 255.5, cy: 406.0 },
  "1/inferno": { w: 153, h: 159, cx: 253.5, cy: 403.5 },
  "2/inferno": { w: 180, h: 187, cx: 251.0, cy: 397.5 },
  "3/inferno": { w: 218, h: 227, cx: 253.0, cy: 369.5 },
  "4/inferno": { w: 247, h: 278, cx: 263.5, cy: 351.0 },
  "5/inferno": { w: 288, h: 303, cx: 256.0, cy: 328.5 },
  "6/inferno": { w: 366, h: 393, cx: 255.0, cy: 291.5 },
  "7/inferno": { w: 384, h: 433, cx: 245.0, cy: 269.5 },
  "8/inferno": { w: 418, h: 482, cx: 255.0, cy: 249.0 },
  "9/inferno": { w: 428, h: 468, cx: 255.0, cy: 260.0 },
  "10/inferno": { w: 398, h: 482, cx: 253.0, cy: 264.0 },
  "11/inferno": { w: 385, h: 441, cx: 250.5, cy: 270.5 },
  "0/volt": { w: 161, h: 161, cx: 255.5, cy: 408.5 },
  "1/volt": { w: 166, h: 170, cx: 254.0, cy: 403.0 },
  "2/volt": { w: 178, h: 179, cx: 254.0, cy: 397.5 },
  "3/volt": { w: 230, h: 236, cx: 254.0, cy: 369.0 },
  "4/volt": { w: 265, h: 278, cx: 257.5, cy: 349.0 },
  "5/volt": { w: 292, h: 310, cx: 254.0, cy: 331.0 },
  "6/volt": { w: 341, h: 367, cx: 241.5, cy: 293.5 },
  "7/volt": { w: 391, h: 422, cx: 249.5, cy: 267.0 },
  "8/volt": { w: 439, h: 476, cx: 257.5, cy: 246.0 },
  "9/volt": { w: 433, h: 483, cx: 251.5, cy: 259.5 },
  "10/volt": { w: 411, h: 497, cx: 255.5, cy: 255.5 },
  "11/volt": { w: 442, h: 482, cx: 259.0, cy: 257.0 },
  "0/secret": { w: 159, h: 164, cx: 256.5, cy: 406.0 },
  "1/secret": { w: 168, h: 178, cx: 252.0, cy: 402.0 },
  "2/secret": { w: 176, h: 187, cx: 257.0, cy: 397.5 },
  "3/secret": { w: 232, h: 237, cx: 253.0, cy: 366.5 },
  "4/secret": { w: 248, h: 259, cx: 256.0, cy: 350.5 },
  "5/secret": { w: 310, h: 321, cx: 255.0, cy: 329.5 },
  "6/secret": { w: 349, h: 371, cx: 253.5, cy: 292.5 },
  "7/secret": { w: 380, h: 411, cx: 256.0, cy: 272.5 },
  "8/secret": { w: 421, h: 480, cx: 258.5, cy: 248.0 },
  "9/secret": { w: 439, h: 472, cx: 254.5, cy: 264.0 },
  "10/secret": { w: 456, h: 491, cx: 257.0, cy: 259.5 },
  "11/secret": { w: 430, h: 491, cx: 255.0, cy: 254.5 },
  "0/rainbow": { w: 149, h: 150, cx: 255.5, cy: 407.0 },
  "1/rainbow": { w: 169, h: 175, cx: 256.5, cy: 400.5 },
  "2/rainbow": { w: 178, h: 181, cx: 254.0, cy: 399.5 },
  "3/rainbow": { w: 224, h: 237, cx: 256.0, cy: 367.5 },
  "4/rainbow": { w: 257, h: 280, cx: 255.5, cy: 348.0 },
  "5/rainbow": { w: 287, h: 299, cx: 248.5, cy: 327.5 },
  "6/rainbow": { w: 342, h: 381, cx: 254.0, cy: 289.5 },
  "7/rainbow": { w: 390, h: 424, cx: 247.0, cy: 272.0 },
  "8/rainbow": { w: 415, h: 478, cx: 255.5, cy: 246.0 },
  "9/rainbow": { w: 445, h: 494, cx: 257.5, cy: 254.0 },
  "10/rainbow": { w: 405, h: 481, cx: 255.5, cy: 258.5 },
  "11/rainbow": { w: 372, h: 451, cx: 254.0, cy: 270.5 },
};

export function petAuraSceneTop(age: number, variation: string, sceneAge: number | "egg" = age) {
  const stage = Math.max(0, Math.min(11, Math.floor(age)));
  const file = AURA_FILE[variation] ?? "nature";
  const pet = PET_BOX[stage] ?? PET_BOX[0];
  const aura = AURA_BOX[`${stage}/${file}`] ?? AURA_BOX["0/nature"];
  const scale = Number(petAuraFit(stage, stage, file).scale);
  const originY = aura.cy / CANVAS;
  const dy = (pet.cy - aura.cy) / CANVAS;
  const auraTop = (aura.cy - aura.h / 2) / CANVAS;
  const fittedTop = originY + (auraTop - originY) * scale + dy;
  const place = petStageFit(stage, sceneAge);
  const petScale = Number(place.scale);
  const shiftY = parseFloat(place.shiftY) / 100;
  return 1 + shiftY - petScale + fittedTop * petScale;
}

export function petAuraFit(age: number, stage: number, file: string) {
  const pet = PET_BOX[Math.max(0, Math.min(11, Math.floor(age)))] ?? PET_BOX[0];
  const aura = AURA_BOX[`${stage}/${file}`] ?? AURA_BOX["0/nature"];
  const scale = Math.max((pet.w * LARGER) / aura.w, (pet.h * LARGER) / aura.h);
  return {
    originX: `${(aura.cx / CANVAS) * 100}%`,
    originY: `${(aura.cy / CANVAS) * 100}%`,
    dx: `${((pet.cx - aura.cx) / CANVAS) * 100}%`,
    dy: `${((pet.cy - aura.cy) / CANVAS) * 100}%`,
    scale: String(scale),
  };
}
