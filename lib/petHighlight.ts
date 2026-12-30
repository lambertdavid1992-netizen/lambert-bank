import { petCareFilmSrc, petCareSound, petFinaleSound, petHatchSound, petLevelSound, type PetCareFilmKind } from "@/components/PetFeedFilm";
import { petLevelFilmSrc } from "@/components/PetLevelFilm";

export type PetHighlightClip = {
  key: string;
  kind: "hatch" | PetCareFilmKind | "level" | "end";
  src: string;
  sound: string | null;
  age: number;
  sceneAge: number | "egg";
  fromAge?: number;
};

export function petHighlightClips(petNo: number, variation: string): PetHighlightClip[] {
  const clips: PetHighlightClip[] = [
    {
      key: "hatch",
      kind: "hatch",
      src: petLevelFilmSrc({ variation, petNo, hatch: true }),
      sound: petHatchSound(petNo),
      age: 0,
      sceneAge: "egg",
    },
  ];
  for (let age = 0; age <= 11; age += 1) {
    for (const kind of ["water", "feed", "play", "train"] as const) {
      clips.push({
        key: `${kind}-${age}`,
        kind,
        src: petCareFilmSrc(kind, age, variation, petNo),
        sound: petCareSound(kind, age, petNo),
        age,
        sceneAge: age,
      });
    }
    if (age < 11) {
      clips.push({
        key: `level-${age}`,
        kind: "level",
        src: petLevelFilmSrc({ fromAge: age, variation, petNo }),
        sound: petLevelSound(age, petNo),
        age,
        sceneAge: age,
        fromAge: age,
      });
    }
  }
  clips.push({
    key: "end",
    kind: "end",
    src: petLevelFilmSrc({ variation, petNo, end: true }),
    sound: petFinaleSound(petNo),
    age: 11,
    sceneAge: 11,
  });
  return clips;
}
