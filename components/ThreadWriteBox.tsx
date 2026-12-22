"use client";

import { useRef, useState } from "react";
import { Emoji } from "@/components/Emoji";
import EmojiField from "@/components/EmojiField";
import { ProfilePhotoChoice } from "@/components/ProfilePhotoChoice";
import { openSiteNotice } from "@/components/SiteNotice";
import { graphemeCount } from "@/lib/composer";
import { fileFromStoredImage } from "@/lib/imageUtils";
import { createClient } from "@/lib/supabase/client";
import { THREAD_POST_CHAR_LIMIT } from "@/lib/socialUpgrade";

export default function ThreadWriteBox({
  username,
  posting,
  photos,
  onPost,
}: {
  username: string;
  posting: boolean;
  photos: { id: string; image_url: string }[];
  onPost: (text: string, file: File | null) => Promise<boolean>;
}) {
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [choiceOpen, setChoiceOpen] = useState(false);
  const [taking, setTaking] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const left = Math.max(0, THREAD_POST_CHAR_LIMIT - graphemeCount(text));

  const clearPhoto = () => {
    setFile(null);
    setPreview((current) => {
      if (current) URL.revokeObjectURL(current);
      return null;
    });
  };

  const useFile = (picked: File) => {
    if (picked.size > 10 * 1024 * 1024) {
      openSiteNotice("Photo not added", "Thought image size exceeds 10MB limit.");
      return;
    }
    setPreview((current) => {
      if (current) URL.revokeObjectURL(current);
      return URL.createObjectURL(picked);
    });
    setFile(picked);
  };

  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        if (posting || (!text.trim() && !file)) return;
        const posted = await onPost(text, file);
        if (!posted) return;
        setText("");
        clearPhoto();
      }}
      className="space-y-3 bg-gray-50 p-4 rounded-xl border border-gray-200"
    >
      <div>
        <EmojiField
          value={text}
          onChange={setText}
          placeholder={`What's on your mind, ${username}?`}
          multiline
          picker
          max={THREAD_POST_CHAR_LIMIT}
        />
        <p className={`mt-1 text-right font-mono text-[10px] leading-none ${left === 0 ? "font-bold text-scarlet" : "text-gray-400"}`}>
          {left.toLocaleString("en-AU")} characters left
        </p>
      </div>
      {preview && (
        <div className="relative w-28 h-28 rounded-lg overflow-hidden border border-gray-300 bg-black">
          <img src={preview} alt="Preview" className="w-full h-full object-cover" />
          <button
            type="button"
            onClick={clearPhoto}
            className="absolute top-1 right-1 bg-black/70 text-white text-[10px] px-1.5 py-0.5 rounded font-bold cursor-pointer hover:bg-scarlet"
          >
            ✕
          </button>
        </div>
      )}
      <div className="flex items-center justify-between pt-1">
        <button
          type="button"
          onClick={() => setChoiceOpen(true)}
          className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white border border-gray-300 hover:bg-gray-100 text-gray-700 shadow-2xs transition cursor-pointer flex items-center gap-1.5"
        >
          <span className="inline-flex items-center gap-1.5"><Emoji emoji="📷" className="h-3.5 w-3.5" align="" /> Attach Image (Max 10MB)</span>
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(event) => {
            const picked = event.target.files?.[0];
            event.target.value = "";
            if (picked) useFile(picked);
          }}
        />
        <ProfilePhotoChoice
          open={choiceOpen}
          title="Attach image"
          photos={photos}
          onClose={() => setChoiceOpen(false)}
          onUpload={() => {
            setChoiceOpen(false);
            fileRef.current?.click();
          }}
          onPick={(imageUrl) => {
            setChoiceOpen(false);
            if (taking) return;
            setTaking(true);
            void fileFromStoredImage(createClient(), imageUrl)
              .then((picked) => useFile(picked))
              .catch((err: unknown) => {
                openSiteNotice("Photo not added", err instanceof Error ? err.message : "That gallery photo could not be opened.");
              })
              .finally(() => setTaking(false));
          }}
        />
        <button
          type="submit"
          disabled={posting || (!text.trim() && !file)}
          className="px-5 py-2 rounded-lg text-xs font-bold bg-brand hover:bg-brand-hover text-gray-900 shadow-sm transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {posting ? "Posting..." : "Post thread"}
        </button>
      </div>
    </form>
  );
}
