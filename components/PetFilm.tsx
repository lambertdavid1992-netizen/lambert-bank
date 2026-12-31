"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type Ref } from "react";
import { ensurePetFilm, petFilmIsWebm, petFilmNeedsStack, petFilmWarming, petStackSrc, peekPetFilmSrc, syncPetLoop } from "@/lib/petFilm";

function subscribePetFilm() {
  return () => {};
}

function clientReady() {
  return true;
}

function serverPending() {
  return false;
}

function assignVideoRef(ref: Ref<HTMLVideoElement> | undefined, node: HTMLVideoElement | null) {
  if (!ref) return;
  if (typeof ref === "function") ref(node);
  else ref.current = node;
}

function filmSize(canvas: HTMLCanvasElement, sourceW: number, sourceH: number) {
  const display = Math.max(canvas.clientWidth, canvas.clientHeight);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.max(64, Math.min(sourceW, Math.round((display || sourceW) * dpr)));
  const height = Math.max(64, Math.round((width / sourceW) * sourceH));
  return { width, height };
}

type StackPainter = {
  draw: (video: HTMLVideoElement) => boolean;
  dispose: () => void;
};

function compileShader(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function createWebGLPainter(canvas: HTMLCanvasElement): StackPainter | null {
  const gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: false, antialias: false });
  if (!gl || gl.isContextLost()) return null;
  const vertex = compileShader(
    gl,
    gl.VERTEX_SHADER,
    "attribute vec2 aPos; varying vec2 vUv; void main(){ vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }"
  );
  const fragment = compileShader(
    gl,
    gl.FRAGMENT_SHADER,
    "precision mediump float; varying vec2 vUv; uniform sampler2D uVideo; void main(){ vec4 color = texture2D(uVideo, vec2(vUv.x, 0.5 + vUv.y * 0.5)); float alpha = texture2D(uVideo, vec2(vUv.x, vUv.y * 0.5)).r; gl_FragColor = vec4(color.rgb, alpha); }"
  );
  const program = gl.createProgram();
  const buffer = gl.createBuffer();
  const texture = gl.createTexture();
  if (!vertex || !fragment || !program || !buffer || !texture) return null;
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(program, "aPos");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.uniform1i(gl.getUniformLocation(program, "uVideo"), 0);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
  gl.clearColor(0, 0, 0, 0);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

  return {
    draw(video) {
      const sourceW = video.videoWidth;
      const sourceH = Math.floor(video.videoHeight / 2);
      if (!sourceW || !sourceH || video.readyState < 2) return false;
      const { width, height } = filmSize(canvas, sourceW, sourceH);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      return true;
    },
    dispose() {
      // Keep the context. The same canvas is reused when the effect remounts,
      // and a lost context cannot paint or fall back to 2D.
      gl.deleteTexture(texture);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
      gl.deleteShader(vertex);
      gl.deleteShader(fragment);
    },
  };
}

function createCanvasPainter(canvas: HTMLCanvasElement): StackPainter | null {
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const color = document.createElement("canvas");
  const mask = document.createElement("canvas");
  return {
    draw(video) {
      const sourceW = video.videoWidth;
      const sourceH = Math.floor(video.videoHeight / 2);
      if (!sourceW || !sourceH || video.readyState < 2) return false;
      const { width, height } = filmSize(canvas, sourceW, sourceH);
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
      if (!colorCtx || !maskCtx) return false;
      colorCtx.drawImage(video, 0, 0, sourceW, sourceH, 0, 0, width, height);
      maskCtx.drawImage(video, 0, sourceH, sourceW, sourceH, 0, 0, width, height);
      const pixels = colorCtx.getImageData(0, 0, width, height);
      const alpha = maskCtx.getImageData(0, 0, width, height).data;
      const data = pixels.data;
      for (let i = 0; i < data.length; i += 4) data[i + 3] = alpha[i];
      ctx.putImageData(pixels, 0, 0);
      return true;
    },
    dispose() {},
  };
}

function StackedPetFilm({
  src,
  className,
  loop,
  syncStart = false,
  hold = false,
  freeze = false,
  syncLoop = false,
  preload = "auto",
  videoRef,
  onReady,
  onEnded,
  onError,
}: {
  src: string;
  className: string;
  loop: boolean;
  syncStart?: boolean;
  hold?: boolean;
  freeze?: boolean;
  syncLoop?: boolean;
  preload?: "auto" | "metadata" | "none";
  videoRef?: Ref<HTMLVideoElement>;
  onReady?: () => void;
  onEnded?: () => void;
  onError?: () => void;
}) {
  const videoEl = useRef<HTMLVideoElement>(null);
  const canvasEl = useRef<HTMLCanvasElement>(null);
  const ready = useRef(false);
  const holdRef = useRef(hold);
  const freezeRef = useRef(freeze);
  const readyFn = useRef(onReady);
  const endedFn = useRef(onEnded);
  const errorFn = useRef(onError);
  holdRef.current = hold;
  freezeRef.current = freeze;
  readyFn.current = onReady;
  endedFn.current = onEnded;
  errorFn.current = onError;
  useHoldPlay(hold, freeze, videoEl, src, syncLoop);

  useEffect(() => {
    const video = videoEl.current;
    const canvas = canvasEl.current;
    if (!video || !canvas) return;
    const painter = createWebGLPainter(canvas) ?? createCanvasPainter(canvas);
    if (!painter) return;
    let frame = 0;
    let videoFrame = 0;
    let stopped = false;
    let lastTime = -1;
    let seekingStart = false;
    ready.current = false;
    const hasVideoFrame = typeof video.requestVideoFrameCallback === "function";

    const markReady = () => {
      if (ready.current || stopped) return;
      ready.current = true;
      readyFn.current?.();
    };

    const paint = () => {
      if (stopped) return;
      if (painter.draw(video) && !video.paused) markReady();
    };

    const tick = () => {
      if (stopped || video.paused || video.ended) return;
      if (video.currentTime !== lastTime) {
        lastTime = video.currentTime;
        paint();
      }
      frame = window.requestAnimationFrame(tick);
    };

    const onVideoFrame = () => {
      if (stopped) return;
      paint();
      if (!video.paused && !video.ended) videoFrame = video.requestVideoFrameCallback(onVideoFrame);
    };

    const startFrames = () => {
      if (hasVideoFrame) {
        if (videoFrame) video.cancelVideoFrameCallback(videoFrame);
        videoFrame = video.requestVideoFrameCallback(onVideoFrame);
        return;
      }
      window.cancelAnimationFrame(frame);
      tick();
    };

    const playFromStart = () => {
      if (stopped || ready.current) return;
      if (syncStart && !painter.draw(video)) return;
      if (!syncStart) painter.draw(video);
      if (holdRef.current || freezeRef.current) {
        markReady();
        return;
      }
      void video.play().catch(() => {});
    };

    const onSeeked = () => {
      if (!seekingStart) return;
      seekingStart = false;
      playFromStart();
    };

    const begin = () => {
      if (stopped || ready.current || seekingStart) return;
      if (video.readyState < 2) return;
      if (video.currentTime > 0.001) {
        seekingStart = true;
        video.pause();
        try {
          video.currentTime = 0;
        } catch {
          seekingStart = false;
          playFromStart();
        }
        return;
      }
      playFromStart();
    };

    const onPlay = () => {
      window.cancelAnimationFrame(frame);
      if (videoFrame) video.cancelVideoFrameCallback(videoFrame);
      startFrames();
    };
    const onLoaded = () => begin();
    const onEnded = () => {
      paint();
      endedFn.current?.();
    };
    const onError = () => errorFn.current?.();

    video.addEventListener("play", onPlay);
    video.addEventListener("loadeddata", onLoaded);
    video.addEventListener("canplay", onLoaded);
    video.addEventListener("seeked", onSeeked);
    video.addEventListener("ended", onEnded);
    video.addEventListener("error", onError);
    begin();
    if (!video.paused) startFrames();

    const onVisibility = () => {
      if (document.hidden) video.pause();
      else if (ready.current && !holdRef.current && !freezeRef.current) void video.play().catch(() => {});
      else begin();
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      stopped = true;
      window.cancelAnimationFrame(frame);
      if (videoFrame) video.cancelVideoFrameCallback(videoFrame);
      video.removeEventListener("play", onPlay);
      video.removeEventListener("loadeddata", onLoaded);
      video.removeEventListener("canplay", onLoaded);
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("ended", onEnded);
      video.removeEventListener("error", onError);
      document.removeEventListener("visibilitychange", onVisibility);
      video.pause();
      painter.dispose();
    };
  }, [src, syncStart]);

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
        autoPlay={!syncStart && !hold && !freeze}
        preload={preload}
        disablePictureInPicture
      />
      <canvas ref={canvasEl} className={className} aria-hidden="true" />
    </>
  );
}

function useHoldPlay(hold: boolean, freeze: boolean, videoRef: { current: HTMLVideoElement | null }, mediaKey?: string | null, syncLoop = false) {
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (freeze) {
      video.pause();
      return;
    }
    if (hold) {
      video.pause();
      if (video.ended || video.currentTime > 0.001) {
        try {
          video.currentTime = 0;
        } catch {
          /* metadata may not be ready yet */
        }
      }
      return;
    }
    const start = () => {
      void video.play().catch(() => {});
    };
    const playSynced = () => {
      if (syncLoop) syncPetLoop(video, 0.04);
      start();
    };
    if (!syncLoop && (video.ended || video.currentTime > 0.001)) {
      const onSeeked = () => {
        video.removeEventListener("seeked", onSeeked);
        start();
      };
      video.addEventListener("seeked", onSeeked);
      try {
        video.currentTime = 0;
      } catch {
        start();
      }
      return () => video.removeEventListener("seeked", onSeeked);
    }
    if (syncLoop && video.readyState < 1) {
      const onMeta = () => {
        video.removeEventListener("loadedmetadata", onMeta);
        playSynced();
      };
      video.addEventListener("loadedmetadata", onMeta);
      return () => video.removeEventListener("loadedmetadata", onMeta);
    }
    playSynced();
    if (!syncLoop) return;
    const tick = window.setInterval(() => {
      if (!video.paused) syncPetLoop(video);
    }, 400);
    return () => window.clearInterval(tick);
  }, [hold, freeze, videoRef, mediaKey, syncLoop]);
}

function useResolvedFilmSrc(src: string, stacked: boolean) {
  const playSrc = stacked && petFilmIsWebm(src) ? petStackSrc(src) : src;
  const [resolved, setResolved] = useState(() => peekPetFilmSrc(playSrc) ?? (petFilmWarming(playSrc) ? "" : playSrc));

  useEffect(() => {
    const warmed = peekPetFilmSrc(playSrc);
    if (warmed) {
      setResolved(warmed);
      return;
    }
    if (!petFilmWarming(playSrc)) {
      setResolved(playSrc);
      return;
    }
    let cancel = false;
    setResolved("");
    void ensurePetFilm(playSrc).then((url) => {
      if (!cancel) setResolved(url);
    });
    return () => {
      cancel = true;
    };
  }, [playSrc]);

  return resolved;
}

export function PetFilm({
  src,
  className,
  loop = false,
  syncStart = false,
  hold = false,
  freeze = false,
  syncLoop = false,
  preload = "auto",
  videoRef,
  onReady,
  onEnded,
  onError,
}: {
  src: string;
  className: string;
  loop?: boolean;
  syncStart?: boolean;
  hold?: boolean;
  freeze?: boolean;
  syncLoop?: boolean;
  preload?: "auto" | "metadata" | "none";
  videoRef?: Ref<HTMLVideoElement>;
  onReady?: () => void;
  onEnded?: () => void;
  onError?: () => void;
}) {
  const client = useSyncExternalStore(subscribePetFilm, clientReady, serverPending);
  const stacked = useSyncExternalStore(subscribePetFilm, petFilmNeedsStack, () => false);
  const [stackFailed, setStackFailed] = useState(false);
  const [nativeFailed, setNativeFailed] = useState(false);
  const started = useRef(false);
  const nativeVideo = useRef<HTMLVideoElement>(null);
  const useStack = nativeFailed || (stacked && !stackFailed);
  const playSrc = useResolvedFilmSrc(src, useStack);

  useEffect(() => {
    setStackFailed(false);
    setNativeFailed(false);
    started.current = false;
  }, [src]);

  useHoldPlay(hold, freeze, nativeVideo, playSrc, syncLoop);

  if (!client || !playSrc) return null;

  if (useStack) {
    return (
      <StackedPetFilm
        key={playSrc}
        src={playSrc}
        className={className}
        loop={loop}
        syncStart={syncStart}
        hold={hold}
        freeze={freeze}
        syncLoop={syncLoop}
        preload={preload}
        videoRef={videoRef}
        onReady={onReady}
        onEnded={onEnded}
        onError={() => {
          if (!stackFailed) setStackFailed(true);
          else onError?.();
        }}
      />
    );
  }

  const startSynced = (video: HTMLVideoElement) => {
    if (!syncStart || started.current) return;
    started.current = true;
    const begin = () => {
      if (hold || freeze) {
        onReady?.();
        return;
      }
      void video.play().catch(() => {});
    };
    if (video.currentTime > 0.001) {
      const onSeeked = () => {
        video.removeEventListener("seeked", onSeeked);
        begin();
      };
      video.addEventListener("seeked", onSeeked);
      try {
        video.currentTime = 0;
      } catch {
        begin();
      }
      return;
    }
    begin();
  };

  return (
    <video
      key={playSrc}
      ref={(node) => {
        nativeVideo.current = node;
        assignVideoRef(videoRef, node);
      }}
      className={className}
      muted
      loop={loop}
      playsInline
      autoPlay={!syncStart && !hold && !freeze}
      preload={preload}
      onPlaying={() => {
        onReady?.();
      }}
      onLoadedData={(event) => {
        if (syncStart) startSynced(event.currentTarget);
        else if (hold || freeze) onReady?.();
        else if (!event.currentTarget.paused) onReady?.();
      }}
      onCanPlay={(event) => {
        if (syncStart) startSynced(event.currentTarget);
      }}
      onEnded={onEnded}
      onError={() => {
        if (!nativeFailed) setNativeFailed(true);
        else onError?.();
      }}
    >
      <source src={playSrc} type={/\.mp4($|\?)/i.test(playSrc) ? "video/mp4" : playSrc.startsWith("blob:") ? undefined : "video/webm"} />
    </video>
  );
}
