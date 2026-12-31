import { petMediaUrl } from "@/lib/petFilm";
import { petArtRoot } from "@/lib/pets";

const AURA_FILES: Record<string, string> = {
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

const PET_FOLDERS: Record<string, string> = {
  Nature: "nature",
  Aqua: "aqua",
  Shadow: "shadow",
  Violet: "shadow",
  Inferno: "inferno",
  Volt: "volt",
  Secret: "secret",
  Rainbow: "nature",
  King: "nature",
};

function collectionRoot(petNo = 1) {
  return petArtRoot(petNo).replace(/^\/pets/, "/pets/collections");
}

export function petCollectionAuraMedia(variation: string) {
  const file = AURA_FILES[variation] ?? "nature";
  return {
    video: petMediaUrl(`/pets/collections/auras/${file}.mp4`),
    poster: petMediaUrl(`/pets/collections/auras/${file}.webp`),
  };
}

export function petCollectionStageSrc() {
  return petMediaUrl("/pets/collections/stages/11.webp");
}

export function petCollectionStillSrc(variation: string, petNo = 1) {
  const folder = PET_FOLDERS[variation] ?? "nature";
  return petMediaUrl(`${collectionRoot(petNo)}/ages/${folder}.webp`);
}

export function petCollectionIdleSrc(variation: string, petNo = 1) {
  const folder = PET_FOLDERS[variation] ?? "nature";
  return petMediaUrl(`${collectionRoot(petNo)}/idles/${folder}.webm`);
}
