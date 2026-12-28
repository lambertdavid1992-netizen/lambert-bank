"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { petCareFile } from "@/components/PetFeedFilm";
import { PetFilm } from "@/components/PetFilm";
import { petFilmNeedsStack } from "@/lib/petFilm";
import { petStageFitStyle } from "@/lib/petStageFit";
import { PET_PINKA_NO, petArtRoot } from "@/lib/pets";

function subscribePhoneFilm() {
  return () => {};
}

const LEVEL_MS = 3040;
const END_MS = 6040;

export function PetLevelFilm({
  fromAge,
  variation,
  hatch = false,
  end = false,
  petNo = 1,
  onReady,
  onDone,
}: {
  fromAge?: number;
  variation: string;
  hatch?: boolean;
  end?: boolean;
  petNo?: number;
  onReady?: (video: HTMLVideoElement | null) => void;
  onDone: () => void;
}) {
  const done = useRef(false);
  const ready = useRef(false);
  const filmVideo = useRef<HTMLVideoElement>(null);
  const finish = useRef(onDone);
  const show = useRef(onReady);
  finish.current = onDone;
  show.current = onReady;
  const [visible, setVisible] = useState(false);
  const phoneFilm = useSyncExternalStore(subscribePhoneFilm, petFilmNeedsStack, () => false);
  const hideIdle = useRef(0);
  const file = petCareFile(variation);
  const folder = hatch ? "hatch" : end ? "11-end" : `${fromAge ?? 0}-${(fromAge ?? 0) + 1}`;
  const holdMs = end ? (petNo === PET_PINKA_NO ? LEVEL_MS : END_MS) : LEVEL_MS;

  const close = () => {
    if (done.current) return;
    done.current = true;
    finish.current();
  };

  const markReady = () => {
    if (ready.current) return;
    ready.current = true;
    setVisible(true);
    if (!phoneFilm) {
      show.current?.(filmVideo.current);
      return;
    }
    hideIdle.current = window.requestAnimationFrame(() => {
      hideIdle.current = window.requestAnimationFrame(() => show.current?.(filmVideo.current));
    });
  };

  useEffect(() => {
    const fallback = window.setTimeout(close, holdMs + 4000);
    return () => {
      window.clearTimeout(fallback);
      window.cancelAnimationFrame(hideIdle.current);
    };
  }, []);

  useEffect(() => {
    if (!visible) return;
    const timer = window.setTimeout(close, holdMs + 600);
    return () => window.clearTimeout(timer);
  }, [visible, holdMs]);

  const fitAge = hatch ? 0 : end ? 11 : (fromAge ?? 0);
  // These Zumi films are larger than 512 so the glow and aura are not clipped.
  const zumi = !hatch && petArtRoot(petNo) === "/pets";
  const expanded = !zumi ? "" : end ? " is-expanded" : folder === "10-11" ? " is-roomy" : folder === "9-10" ? " is-high" : "";
  return (
    <span className="pet-stage-fit is-care-film" style={petStageFitStyle(fitAge, hatch ? "egg" : fitAge)}>
      <PetFilm
        src={`${petArtRoot(petNo)}/levels/${folder}/${file}.webm`}
        videoRef={filmVideo}
        className={`pet-master-hatchling pet-hatchling-feed${expanded}${visible ? " is-ready" : ""}${variation === "Rainbow" ? " is-rainbow" : ""}`}
        syncStart
        onReady={markReady}
        onEnded={close}
        onError={close}
      />
    </span>
  );
}
