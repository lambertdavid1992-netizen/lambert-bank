"use client";

import { useEffect, useState } from "react";

export function ProfilePhotoChoice({
  open,
  photos,
  currentUrl,
  title = "Change photo",
  onClose,
  onUpload,
  onPick,
}: {
  open: boolean;
  photos: { id: string; image_url: string }[];
  currentUrl?: string | null;
  title?: string;
  onClose: () => void;
  onUpload: () => void;
  onPick: (imageUrl: string) => void;
}) {
  const [gallery, setGallery] = useState(false);
  useEffect(() => {
    if (!open) setGallery(false);
  }, [open]);
  if (!open) return null;
  const choices = photos.filter((photo) => photo.image_url && photo.image_url !== currentUrl);
  return (
    <div className="fixed inset-0 z-[520] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div className="flex max-h-[80vh] w-full max-w-sm flex-col overflow-hidden rounded-xl border border-gray-200 bg-white text-left shadow-2xl">
        <div className="flex items-center justify-between bg-black p-4 font-bold text-white">
          <h3 className="text-base font-bold text-white">{gallery ? "Choose from gallery" : title}</h3>
          <button type="button" onClick={onClose} className="cursor-pointer text-lg leading-none text-gray-400 hover:text-white">
            ✕
          </button>
        </div>
        <div className="h-1 bg-brand" />
        {gallery ? (
          <div className="min-h-0 space-y-3 overflow-y-auto p-4">
            {choices.length === 0 ? (
              <p className="text-xs font-medium text-gray-600">No other photos in your gallery yet.</p>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                {choices.map((photo) => (
                  <button
                    key={photo.id}
                    type="button"
                    onClick={() => onPick(photo.image_url)}
                    className="aspect-square cursor-pointer overflow-hidden rounded-lg border border-gray-200 bg-gray-100"
                  >
                    <img src={photo.image_url} alt="" className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={() => setGallery(false)}
              className="w-full cursor-pointer rounded border border-gray-300 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-100"
            >
              Back
            </button>
          </div>
        ) : (
          <div className="space-y-2 p-4">
            <button
              type="button"
              onClick={onUpload}
              className="w-full cursor-pointer rounded bg-brand py-2.5 text-xs font-bold text-gray-900 hover:bg-brand-hover"
            >
              Upload a photo
            </button>
            <button
              type="button"
              onClick={() => setGallery(true)}
              className="w-full cursor-pointer rounded border border-gray-300 py-2.5 text-xs font-bold text-gray-900 hover:bg-gray-100"
            >
              Choose from gallery
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
