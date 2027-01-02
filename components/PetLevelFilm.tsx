"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { petCareFile } from "@/components/PetFeedFilm";
import { PetFilm } from "@/components/PetFilm";
import { PetFilmRoom } from "@/components/PetFilmRoom";
import { petFilmNeedsStack, petMediaUrl, preloadPetFilm } from "@/lib/petFilm";
import { petHatchTransform, petLevelHandoff, petLevelProgress, petLevelTransform, petStageFitStyle } from "@/lib/petStageFit";
import { PET_EMBER_NO, PET_GLIMMER_NO, PET_IRON_CLAW_NO, PET_PINKA_NO, PET_SCOUTER_NO, PET_VENOMAX_NO, petArtRoot, petCareSmooth, petFilmClass } from "@/lib/pets";

function subscribePhoneFilm() {
  return () => {};
}

const LEVEL_MS = 3040;
const END_MS = 6040;

export function petLevelFilmSrc({
  fromAge,
  variation,
  hatch = false,
  end = false,
  petNo = 1,
}: {
  fromAge?: number;
  variation: string;
  hatch?: boolean;
  end?: boolean;
  petNo?: number;
}) {
  const file = petCareFile(variation);
  const folder = hatch ? "hatch" : end ? "11-end" : `${fromAge ?? 0}-${(fromAge ?? 0) + 1}`;
  return petMediaUrl(`${petArtRoot(petNo)}/levels/${folder}/${file}.webm`);
}

export function preloadPetLevelFilm(options: {
  fromAge?: number;
  variation: string;
  hatch?: boolean;
  end?: boolean;
  petNo?: number;
  urgent?: boolean;
}) {
  preloadPetFilm(petLevelFilmSrc(options), options.urgent);
}

/** The opening frame of the hatch film as a still image, so many eggs can show without video decoders. */
export function PetEggStill({ variation, petNo }: { variation: string; petNo: number }) {
  const noVideo = useRef<HTMLVideoElement>(null);
  const artRoot = petArtRoot(petNo);
  return (
    <PetFilmRoom artRoot={artRoot} film="levels/hatch" from={0} to={0} video={noVideo} active={false}>
      <span className="pet-stage-fit is-care-film" style={{ transformOrigin: "0 0", transform: petHatchTransform(artRoot) }}>
        <img
          src={petMediaUrl(`${artRoot}/levels/hatch/${petCareFile(variation)}.webp`)}
          alt=""
          draggable={false}
          style={{ maxWidth: "none" }}
          className={`pet-master-hatchling pet-hatchling-feed${petFilmClass(petNo, "levels/hatch")} is-ready${variation === "Rainbow" ? " is-rainbow" : ""}`}
        />
      </span>
    </PetFilmRoom>
  );
}

export function PetLevelFilm({
  fromAge,
  variation,
  hatch = false,
  end = false,
  petNo = 1,
  armed = true,
  freeze = false,
  holdEnd = false,
  onReady,
  onDone,
  onFail,
}: {
  fromAge?: number;
  variation: string;
  hatch?: boolean;
  end?: boolean;
  petNo?: number;
  armed?: boolean;
  freeze?: boolean;
  holdEnd?: boolean;
  onReady?: (video: HTMLVideoElement | null) => void;
  onDone: () => void;
  onFail?: () => void;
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
  const folder = hatch ? "hatch" : end ? "11-end" : `${fromAge ?? 0}-${(fromAge ?? 0) + 1}`;
  const longPinka = petNo === PET_PINKA_NO && (folder === "9-10" || folder === "11-end");
  const holdMs = longPinka ? 4040 : end ? (petNo === PET_PINKA_NO || petNo === PET_IRON_CLAW_NO || petNo === PET_VENOMAX_NO || petNo === PET_GLIMMER_NO || petNo === PET_SCOUTER_NO || petNo === PET_EMBER_NO ? LEVEL_MS : END_MS) : LEVEL_MS;

  const armedNow = useRef(armed);
  armedNow.current = armed;
  const close = () => {
    if (!armedNow.current || done.current) return;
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
    if (!armed) {
      done.current = false;
      return;
    }
    if (ready.current) show.current?.(filmVideo.current);
    const fallback = window.setTimeout(close, holdMs + 4000);
    return () => {
      window.clearTimeout(fallback);
      window.cancelAnimationFrame(hideIdle.current);
    };
  }, [armed, holdMs]);

  useEffect(() => {
    if (!visible || !armed) return;
    const timer = window.setTimeout(close, holdMs + 600);
    return () => window.clearTimeout(timer);
  }, [visible, holdMs, armed]);

  const fitAge = hatch ? 0 : end ? 11 : (fromAge ?? 0);
  const wrapRef = useRef<HTMLSpanElement>(null);
  const artRoot = petArtRoot(petNo);
  const glides = !hatch && !end && fitAge < 11;

  useEffect(() => {
    if (!glides || !visible) return;
    let frame = 0;
    const tick = () => {
      const wrap = wrapRef.current;
      const video = filmVideo.current;
      if (wrap && video) {
        wrap.style.transform = petLevelTransform(artRoot, fitAge, petLevelProgress(video));
        wrap.style.opacity = holdEnd ? "1" : String(1 - petLevelHandoff(video));
      }
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [glides, visible, fitAge, artRoot, holdEnd]);

  useEffect(() => {
    if (!hatch || !visible) return;
    let frame = 0;
    let shown = 0;
    const video = filmVideo.current;
    const paint = (seconds: number) => {
      if (wrapRef.current) wrapRef.current.style.transform = petHatchTransform(artRoot, seconds);
    };
    if (video?.requestVideoFrameCallback) {
      // Follow the frame on screen so a cut in the film and its correction land together.
      const onFrame: VideoFrameRequestCallback = (_, meta) => {
        paint(meta.mediaTime + 0.001);
        shown = video.requestVideoFrameCallback(onFrame);
      };
      shown = video.requestVideoFrameCallback(onFrame);
      return () => video.cancelVideoFrameCallback(shown);
    }
    const tick = () => {
      if (video) paint(video.currentTime);
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [hatch, visible, artRoot]);

  // These Zumi films are larger than 512 so the glow and aura are not clipped.
  const zumi = !hatch && petArtRoot(petNo) === "/pets";
  const expanded = !zumi ? "" : end ? " is-expanded" : folder === "10-11" ? " is-roomy" : folder === "9-10" ? " is-high" : "";
  return (
    <PetFilmRoom artRoot={artRoot} film={`levels/${folder}`} from={fitAge} to={glides ? fitAge + 1 : fitAge} video={filmVideo} active={visible && armed}>
      <span ref={wrapRef} className={`pet-stage-fit is-care-film${petCareSmooth(petNo) && !hatch ? " is-smooth" : ""}`} style={glides ? { transformOrigin: "0 0", transform: petLevelTransform(artRoot, fitAge, 0) } : hatch ? { transformOrigin: "0 0", transform: petHatchTransform(artRoot) } : petStageFitStyle(fitAge, fitAge, artRoot)}>
        <PetFilm
          src={petLevelFilmSrc({ fromAge, variation, hatch, end, petNo })}
          videoRef={filmVideo}
          className={`pet-master-hatchling pet-hatchling-feed${expanded}${petFilmClass(petNo, `levels/${folder}`)}${visible && (armed || freeze) ? " is-ready" : ""}${variation === "Rainbow" ? " is-rainbow" : ""}`}
          syncStart
          hold={!armed && !freeze}
          freeze={freeze}
          onReady={markReady}
          onEnded={close}
          onError={() => {
            close();
            if (!armedNow.current) onFail?.();
          }}
        />
      </span>
    </PetFilmRoom>
  );
}
