"""Build smaller collection-grid stills and idle films from the raise-screen art."""

from __future__ import annotations

import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
PETS = ROOT / "public" / "pets"
OUT = PETS / "collections"
FFMPEG = Path(
    r"C:\Users\david\AppData\Roaming\Python\Python314\site-packages\imageio_ffmpeg\binaries\ffmpeg-win-x86_64-v9.0.2.exe"
)
ART_ROOTS = ["", "pinka", "ironclaw", "venomax", "glimmer", "scouter", "ember"]
VARIATIONS = ["nature", "aqua", "shadow", "inferno", "volt", "secret"]
AURAS = ["nature", "aqua", "shadow", "inferno", "volt", "secret", "rainbow"]
STILL_MAX = 384
FILM_MAX = 384


def art_dir(name: str) -> Path:
    return PETS / name if name else PETS


def out_dir(name: str) -> Path:
    return OUT / name if name else OUT


def even(value: int) -> int:
    return max(2, value - (value % 2))


def fit(width: int, height: int, longest: int) -> tuple[int, int]:
    scale = min(1.0, longest / max(width, height))
    return even(round(width * scale)), even(round(height * scale))


def save_webp(src: Path, dest: Path, longest: int) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(src) as image:
        image = image.convert("RGBA") if image.mode in {"P", "LA"} or "A" in image.getbands() else image.convert("RGB")
        width, height = fit(*image.size, longest)
        if (width, height) != image.size:
            image = image.resize((width, height), Image.Resampling.LANCZOS)
        image.save(dest, "WEBP", quality=72, method=6)


def run_ffmpeg(args: list[str]) -> None:
    result = subprocess.run(
        [str(FFMPEG), "-y", "-hide_banner", "-loglevel", "error", *args],
        capture_output=True,
        text=True,
    )
    if result.returncode != 0:
        raise RuntimeError(result.stderr.strip() or "ffmpeg failed")


def encode_webm(src: Path, dest: Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    run_ffmpeg(
        [
            "-c:v",
            "libvpx-vp9",
            "-i",
            str(src),
            "-vf",
            f"scale='min({FILM_MAX},iw)':'min({FILM_MAX},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,format=yuva420p",
            "-c:v",
            "libvpx-vp9",
            "-pix_fmt",
            "yuva420p",
            "-auto-alt-ref",
            "0",
            "-b:v",
            "0",
            "-crf",
            "40",
            "-row-mt",
            "1",
            "-an",
            str(dest),
        ]
    )


def encode_mp4(src: Path, dest: Path, stacked: bool) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    longest = FILM_MAX * 2 if stacked else FILM_MAX
    run_ffmpeg(
        [
            "-i",
            str(src),
            "-vf",
            f"scale='min({FILM_MAX},iw)':'min({longest},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            "-crf",
            "28",
            "-preset",
            "medium",
            "-movflags",
            "+faststart",
            "-an",
            str(dest),
        ]
    )


def jobs() -> list[tuple[str, Path, Path]]:
    planned: list[tuple[str, Path, Path]] = []
    for aura in AURAS:
        planned.append(("webp", PETS / "auras" / "11" / f"{aura}.jpg", OUT / "auras" / f"{aura}.webp"))
        planned.append(("aura", PETS / "auras" / "11" / f"{aura}.mp4", OUT / "auras" / f"{aura}.mp4"))
    planned.append(("webp-stage", PETS / "stages" / "11.jpg", OUT / "stages" / "11.webp"))
    for root in ART_ROOTS:
        src_root = art_dir(root)
        dest_root = out_dir(root)
        if not src_root.exists():
            continue
        for variation in VARIATIONS:
            still = src_root / "ages" / variation / "11.png"
            idle_webm = src_root / "idles" / "apocalyptic" / f"{variation}.webm"
            idle_mp4 = src_root / "idles" / "apocalyptic" / f"{variation}.mp4"
            if still.exists():
                planned.append(("webp", still, dest_root / "ages" / f"{variation}.webp"))
            if idle_webm.exists():
                planned.append(("webm", idle_webm, dest_root / "idles" / f"{variation}.webm"))
            if idle_mp4.exists():
                planned.append(("mp4-stacked", idle_mp4, dest_root / "idles" / f"{variation}.mp4"))
    return planned


def run_job(kind: str, src: Path, dest: Path) -> str:
    if kind == "webp":
        save_webp(src, dest, STILL_MAX)
    elif kind == "webp-stage":
        save_webp(src, dest, 512)
    elif kind == "webm":
        encode_webm(src, dest)
    elif kind == "aura":
        encode_mp4(src, dest, stacked=False)
    elif kind == "mp4-stacked":
        encode_mp4(src, dest, stacked=True)
    else:
        raise RuntimeError(kind)
    return f"{dest.relative_to(PETS)} ({dest.stat().st_size // 1024} KB)"


def main() -> int:
    if not FFMPEG.exists():
        print(f"missing ffmpeg: {FFMPEG}", file=sys.stderr)
        return 1
    planned = jobs()
    print(f"building {len(planned)} collection files")
    failed = 0
    with ThreadPoolExecutor(max_workers=3) as pool:
        futures = {pool.submit(run_job, kind, src, dest): dest for kind, src, dest in planned}
        for future in as_completed(futures):
            dest = futures[future]
            try:
                print(future.result())
            except Exception as error:
                failed += 1
                print(f"FAIL {dest}: {error}", file=sys.stderr)
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
