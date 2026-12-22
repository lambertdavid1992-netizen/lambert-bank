interface CompressOptions {
  maxSizeMB?: number;
  maxWidthOrHeight?: number;
}

function sniffImage(bytes: ArrayBuffer): { contentType: string; extension: string } | null {
  const head = new Uint8Array(bytes.slice(0, 12));
  if (head[0] === 0xff && head[1] === 0xd8) return { contentType: "image/jpeg", extension: "jpg" };
  if (head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47) return { contentType: "image/png", extension: "png" };
  if (head[0] === 0x47 && head[1] === 0x49 && head[2] === 0x46) return { contentType: "image/gif", extension: "gif" };
  if (
    head[0] === 0x52 &&
    head[1] === 0x49 &&
    head[2] === 0x46 &&
    head[3] === 0x46 &&
    head[8] === 0x57 &&
    head[9] === 0x45 &&
    head[10] === 0x42 &&
    head[11] === 0x50
  ) {
    return { contentType: "image/webp", extension: "webp" };
  }
  return null;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = "async";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("decode"));
    image.src = url;
  });
}

/** Paint on the main thread. A background WebP worker was saving a white canvas on some phones. */
async function rasterJpeg(source: Blob, maxEdge: number): Promise<Blob | null> {
  const url = URL.createObjectURL(source);
  try {
    const image = await loadImage(url);
    let width = image.naturalWidth;
    let height = image.naturalHeight;
    if (!width || !height) return null;
    const scale = Math.min(1, maxEdge / Math.max(width, height));
    width = Math.max(1, Math.round(width * scale));
    height = Math.max(1, Math.round(height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob((value) => resolve(value), "image/jpeg", 0.9));
    return blob && blob.size > 32 ? blob : null;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** A failed paint is a solid white rectangle. A real photo has at least one darker pixel. */
async function solidWhite(blob: Blob): Promise<boolean> {
  const url = URL.createObjectURL(blob);
  try {
    const image = await loadImage(url);
    const canvas = document.createElement("canvas");
    canvas.width = 24;
    canvas.height = 24;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context || !image.naturalWidth) return true;
    context.drawImage(image, 0, 0, 24, 24);
    const data = context.getImageData(0, 0, 24, 24).data;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] < 250 || data[i + 1] < 250 || data[i + 2] < 250) return false;
    }
    return true;
  } catch {
    return true;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function prepareUploadImage(
  file: File,
  maxEdge = 1440
): Promise<{ body: Blob; contentType: string; extension: string }> {
  const painted = await rasterJpeg(file, maxEdge);
  if (painted) {
    if (await solidWhite(painted)) {
      throw new Error("This photo came out blank. Try another one, or save it as a JPG first.");
    }
    return { body: painted, contentType: "image/jpeg", extension: "jpg" };
  }
  const bytes = await file.arrayBuffer();
  const sniffed = sniffImage(bytes);
  if (sniffed && bytes.byteLength > 32) {
    return { body: new Blob([bytes], { type: sniffed.contentType }), contentType: sniffed.contentType, extension: sniffed.extension };
  }
  throw new Error("This photo could not be prepared. Save it as a JPG and try again.");
}

export async function compressImageFile(file: File, options?: CompressOptions): Promise<File> {
  const prepared = await prepareUploadImage(file, options?.maxWidthOrHeight ?? 1440);
  const baseName = file.name.substring(0, file.name.lastIndexOf(".")) || file.name || "photo";
  return new File([prepared.body], `${baseName}.${prepared.extension}`, { type: prepared.contentType });
}

/** Copy a stored photo into a new file so a thread can keep its own image. */
export async function fileFromStoredImage(
  supabase: { storage: { from: (bucket: string) => { download: (path: string) => Promise<{ data: Blob | null; error: { message?: string } | null }> } } },
  url: string
): Promise<File> {
  const stored = mediaStorageRef(url);
  let blob: Blob | null = null;
  if (stored) {
    const { data, error } = await supabase.storage.from(stored.bucket).download(stored.path);
    if (!error && data) blob = data;
  }
  if (!blob) {
    const response = await fetch(url);
    if (!response.ok) throw new Error("That gallery photo could not be opened.");
    blob = await response.blob();
  }
  const type = blob.type.startsWith("image/") ? blob.type : "image/jpeg";
  const extension = type.includes("png") ? "png" : type.includes("webp") ? "webp" : "jpg";
  return new File([blob], `gallery.${extension}`, { type });
}

/**
 * Extracts the storage path from a Supabase public URL.
 * e.g., ".../public/gallery/david/image.webp" -> "david/image.webp"
 */
export function extractStoragePath(publicUrl: string, bucketName: string): string | null {
  try {
    const marker = `/${bucketName}/`;
    const index = publicUrl.indexOf(marker);
    if (index === -1) return null;
    return decodeURIComponent(publicUrl.substring(index + marker.length));
  } catch {
    return null;
  }
}

/** Thread/gallery images live in profile-photos (gallery bucket historically failed uploads). */
export const MEDIA_BUCKET = "profile-photos";

export function mediaStorageRef(publicUrl: string | null | undefined): { bucket: string; path: string } | null {
  if (!publicUrl) return null;
  for (const bucket of [MEDIA_BUCKET, "gallery"] as const) {
    const path = extractStoragePath(publicUrl, bucket);
    if (path) return { bucket, path };
  }
  return null;
}