export async function compressVideoFile(file: File, maxBytes: number): Promise<File | null> {
  if (typeof document === "undefined" || typeof MediaRecorder === "undefined") return null;

  const video = document.createElement("video");
  video.preload = "auto";
  video.playsInline = true;
  video.src = URL.createObjectURL(file);

  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error("Could not read that video."));
    });

    const duration = video.duration;
    if (!Number.isFinite(duration) || duration <= 0) return null;

    const scale = Math.min(1, 1280 / Math.max(video.videoWidth || 1, 1));
    const width = Math.max(2, Math.round(((video.videoWidth || 2) * scale) / 2) * 2);
    const height = Math.max(2, Math.round(((video.videoHeight || 2) * scale) / 2) * 2);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx || typeof canvas.captureStream !== "function") return null;

    const stream = canvas.captureStream(24);
    let audioCtx: AudioContext | null = null;
    try {
      audioCtx = new AudioContext();
      const source = audioCtx.createMediaElementSource(video);
      const dest = audioCtx.createMediaStreamDestination();
      source.connect(dest);
      dest.stream.getAudioTracks().forEach((track) => stream.addTrack(track));
    } catch {
      audioCtx = null;
    }

    const mimeType = ["video/webm;codecs=vp8,opus", "video/webm;codecs=vp9,opus", "video/webm", "video/mp4"].find((type) =>
      MediaRecorder.isTypeSupported(type)
    );
    if (!mimeType) return null;

    const bitsPerSecond = Math.min(2_500_000, Math.max(200_000, Math.floor((maxBytes * 8) / duration)));
    const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: bitsPerSecond });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (event) => {
      if (event.data.size) chunks.push(event.data);
    };
    const stopped = new Promise<void>((resolve) => {
      recorder.onstop = () => resolve();
    });

    recorder.start(500);
    const draw = () => {
      if (video.ended || video.paused) return;
      ctx.drawImage(video, 0, 0, width, height);
      requestAnimationFrame(draw);
    };
    video.onplay = () => draw();
    try {
      await video.play();
    } catch {
      video.muted = true;
      await video.play();
    }
    await new Promise<void>((resolve) => {
      if (video.ended) resolve();
      else video.onended = () => resolve();
    });
    if (recorder.state !== "inactive") recorder.stop();
    await stopped;
    stream.getTracks().forEach((track) => track.stop());
    await audioCtx?.close().catch(() => undefined);

    const type = mimeType.split(";")[0] || "video/webm";
    const blob = new Blob(chunks, { type });
    if (!blob.size) return null;
    const base = file.name.replace(/\.[^.]+$/, "") || "video";
    const ext = type === "video/mp4" ? "mp4" : "webm";
    return new File([blob], `${base}.${ext}`, { type });
  } finally {
    URL.revokeObjectURL(video.src);
    video.src = "";
  }
}
