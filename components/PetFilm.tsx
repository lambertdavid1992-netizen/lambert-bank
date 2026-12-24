"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type Ref } from "react";
import { petFilmNeedsStack, petStackSrc } from "@/lib/petFilm";

function subscribePetFilm() {
  return () => {};
}

function assignVideoRef(ref: Ref<HTMLVideoElement> | undefined, node: HTMLVideoElement | null) {
  if (!ref) return;
  if (typeof ref === "function") ref(node);
  else ref.current = node;
}

function drawStackedFrame(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  color: HTMLCanvasElement,
  mask: HTMLCanvasElement
) {
  const sourceW = video.videoWidth;
  const sourceH = Math.floor(video.videoHeight / 2);
  if (!sourceW || !sourceH) return;
  const display = Math.max(canvas.clientWidth, canvas.clientHeight);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.max(64, Math.min(sourceW, Math.round((display || sourceW) * dpr)));
  const height = Math.max(64, Math.round((width / sourceW) * sourceH));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
    color.width = width;
    color.height = height;
    mask.width = width;
    mask.height = height;
  }
  const colorCtx = color.getContext("2d", { willReadFrequently: true });
  const maskCtx = mask.getContext("2d", { willReadFrequently: true });
  if (!colorCtx || !maskCtx) return;
  colorCtx.drawImage(video, 0, 0, sourceW, sourceH, 0, 0, width, height);
  maskCtx.drawImage(video, 0, sourceH, sourceW, sourceH, 0, 0, width, height);
  const pixels = colorCtx.getImageData(0, 0, width, height);
  const alpha = maskCtx.getImageData(0, 0, width, height).data;
  const data = pixels.data;
  for (let i = 0; i < data.length; i += 4) data[i + 3] = alpha[i];
  ctx.putImageData(pixels, 0, 0);
}

function StackedPetFilm({
  src,
  className,
  loop,
  videoRef,
  onReady,
  onEnded,
  onError,
}: {
  src: string;
  className: string;
  loop: boolean;
  videoRef?: Ref<HTMLVideoElement>;
  onReady?: () => void;
  onEnded?: () => void;
  onError?: () => void;
}) {
  const videoEl = useRef<HTMLVideoElement>(null);
  const canvasEl = useRef<HTMLCanvasElement>(null);
  const ready = useRef(false);
  const readyFn = useRef(onReady);
  const endedFn = useRef(onEnded);
  const errorFn = useRef(onError);
  readyFn.current = onReady;
  endedFn.current = onEnded;
  errorFn.current = onError;

  useEffect(() => {
    const video = videoEl.current;
    const canvas = canvasEl.current;
    if (!video || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const color = document.createElement("canvas");
    const mask = document.createElement("canvas");
    let frame = 0;
    let stopped = false;
    ready.current = false;

    const markReady = () => {
      if (ready.current || stopped) return;
      ready.current = true;
      readyFn.current?.();
    };

    const paint = () => {
      if (stopped) return;
      drawStackedFrame(video, canvas, ctx, color, mask);
      if (video.readyState >= 2) markReady();
    };

    const schedule = () => {
      if (stopped || video.paused || video.ended) return;
      paint();
      const withVideoFrame = video as HTMLVideoElement & {
        requestVideoFrameCallback?: (callback: () => void) => number;
      };
      if (withVideoFrame.requestVideoFrameCallback) withVideoFrame.requestVideoFrameCallback(schedule);
      else frame = window.requestAnimationFrame(schedule);
    };

    const onPlay = () => {
      markReady();
      schedule();
    };
    const onLoaded = () => {
      paint();
      markReady();
    };
    const onEnded = () => {
      paint();
      endedFn.current?.();
    };
    const onError = () => errorFn.current?.();

    video.addEventListener("play", onPlay);
    video.addEventListener("loadeddata", onLoaded);
    video.addEventListener("ended", onEnded);
    video.addEventListener("error", onError);
    void video.play().catch(() => {});
    if (!video.paused) schedule();

    const onVisibility = () => {
      if (document.hidden) video.pause();
      else void video.play().catch(() => {});
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      stopped = true;
      window.cancelAnimationFrame(frame);
      video.removeEventListener("play", onPlay);
      video.removeEventListener("loadeddata", onLoaded);
      video.removeEventListener("ended", onEnded);
      video.removeEventListener("error", onError);
      document.removeEventListener("visibilitychange", onVisibility);
      video.pause();
    };
  }, [src]);

  return (
    <>
      <video
        ref={(node) => {
          videoEl.current = node;
          assignVideoRef(videoRef, node);
        }}
        className="pet-film-decode"
        src={src}
        muted
        loop={loop}
        playsInline
        autoPlay
        preload="auto"
        disablePictureInPicture
      />
      <canvas ref={canvasEl} className={className} aria-hidden="true" />
    </>
  );
}

export function PetFilm({
  src,
  className,
  loop = false,
  videoRef,
  onReady,
  onEnded,
  onError,
}: {
  src: string;
  className: string;
  loop?: boolean;
  videoRef?: Ref<HTMLVideoElement>;
  onReady?: () => void;
  onEnded?: () => void;
  onError?: () => void;
}) {
  const stacked = useSyncExternalStore(subscribePetFilm, petFilmNeedsStack, () => false);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    setFallback(false);
  }, [src]);

  if (stacked && !fallback) {
    return (
      <StackedPetFilm
        key={src}
        src={petStackSrc(src)}
        className={className}
        loop={loop}
        videoRef={videoRef}
        onReady={onReady}
        onEnded={onEnded}
        onError={() => setFallback(true)}
      />
    );
  }

  return (
    <video
      key={src}
      ref={videoRef}
      className={className}
      muted
      loop={loop}
      playsInline
      autoPlay
      preload="auto"
      onLoadedData={onReady}
      onPlaying={onReady}
      onEnded={onEnded}
      onError={onError}
    >
      <source src={src} type="video/webm" />
    </video>
  );
}
