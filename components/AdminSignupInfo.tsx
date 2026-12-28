"use client";

import { useRef, useState } from "react";
import Handle from "@/components/AdminBadge";
import { gemBorderStyle } from "@/components/ProfileRanks";
import { TrashMenuIcon } from "@/components/ActionMenu";
import { compressImageFile } from "@/lib/imageUtils";
import { retireReplacedAvatar, saveProfilePhoto } from "@/lib/profilePhoto";
import { utcDateTime } from "@/lib/utc";

function ageFromDob(dobString: string) {
  if (!dobString) return "N/A";
  const dob = new Date(dobString);
  if (isNaN(dob.getTime())) return dobString;
  const diff = Date.now() - dob.getTime();
  return Math.abs(new Date(diff).getUTCFullYear() - 1970);
}

export default function AdminSignupInfo({
  profile,
  supabase,
  showJoined,
  onClose,
  onDelete,
  onPhotoSaved,
}: {
  profile: any;
  supabase: any;
  showJoined?: boolean;
  onClose: () => void;
  onDelete: () => void;
  onPhotoSaved?: (photoUrl: string) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [photoUrl, setPhotoUrl] = useState(profile.photo_url || "");
  const [password, setPassword] = useState("");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");

  const changePhoto = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setNotice("Profile picture size exceeds 10MB limit.");
      return;
    }
    setBusy("photo");
    setNotice("");
    try {
      const compressed = await compressImageFile(file, { maxSizeMB: 0.1, maxWidthOrHeight: 500 });
      const avatarType = compressed.type?.startsWith("image/") ? compressed.type : "image/jpeg";
      const avatarExt = avatarType.includes("png") ? "png" : avatarType.includes("webp") ? "webp" : "jpg";
      const filePath = `${profile.username}/avatar-${Date.now()}.${avatarExt}`;
      const { error: uploadError } = await supabase.storage
        .from("profile-photos")
        .upload(filePath, compressed, { contentType: avatarType, upsert: true });
      if (uploadError) throw uploadError;
      const { data: { publicUrl } } = supabase.storage.from("profile-photos").getPublicUrl(filePath);
      const savedUrl = await saveProfilePhoto(supabase, profile, publicUrl);
      await retireReplacedAvatar(supabase, photoUrl, savedUrl);
      setPhotoUrl(savedUrl);
      onPhotoSaved?.(savedUrl);
      setNotice("Profile picture updated.");
    } catch (err: any) {
      setNotice(err?.message || "Profile picture was not saved.");
    } finally {
      setBusy("");
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const savePassword = async () => {
    if (password.trim().length < 6) {
      setNotice("Password must be at least 6 characters.");
      return;
    }
    setBusy("password");
    setNotice("");
    const { error } = await supabase.rpc("deez_admin_set_password", {
      p_user_id: profile.user_id,
      p_password: password.trim(),
    });
    setBusy("");
    if (error) {
      setNotice(error.message);
      return;
    }
    setPassword("");
    setNotice("Password updated.");
  };

  const savePin = async () => {
    if (!/^\d{6}$/.test(pin.trim())) {
      setNotice("PIN must be exactly 6 digits.");
      return;
    }
    setBusy("pin");
    setNotice("");
    const { error } = await supabase.rpc("deez_admin_set_pin", {
      p_user_id: profile.user_id,
      p_pin: pin.trim(),
    });
    setBusy("");
    if (error) {
      setNotice(error.message);
      return;
    }
    setPin("");
    setNotice("2FA PIN updated.");
  };

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-[200]">
      <div className="bg-white rounded-xl shadow-2xl border border-gray-200 w-full max-w-lg overflow-hidden transition-all text-left">
        <div className="bg-[#000000] text-white p-4 flex justify-between items-center font-bold">
          <h3 className="text-base font-bold text-white">
            Signup Info: {profile.first_name} {profile.last_name}
          </h3>
          <button type="button" onClick={onClose} className="text-gray-400 hover:text-white text-lg leading-none cursor-pointer">
            ✕
          </button>
        </div>
        <div className="h-1 bg-brand" />

        <div className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
          <div className="flex items-center gap-4 pb-4 border-b border-gray-100">
            <div style={gemBorderStyle(profile?.balance_cents)} className="w-20 h-24 rounded-lg bg-gray-100 border-[3px] overflow-hidden shrink-0 flex items-center justify-center">
              {photoUrl ? (
                <img src={photoUrl} alt="Profile" className="w-full h-full object-cover" />
              ) : (
                <span className="text-[10px] text-gray-400">No Photo</span>
              )}
            </div>
            <div className="space-y-1 text-xs">
              <p><span className="font-bold text-gray-400 uppercase text-[10px]">Full Name:</span> {profile.first_name} {profile.last_name}</p>
              <p><span className="font-bold text-gray-400 uppercase text-[10px]">Username:</span> <Handle name={profile.username} /></p>
              <p><span className="font-bold text-gray-400 uppercase text-[10px]">Email:</span> {profile.email}</p>
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(event) => void changePhoto(event.target.files?.[0])} />
              <button
                type="button"
                disabled={Boolean(busy)}
                onClick={() => fileRef.current?.click()}
                className="mt-1 rounded bg-brand px-2 py-1 text-[10px] font-bold uppercase text-gray-900 disabled:opacity-50"
              >
                {busy === "photo" ? "Saving photo..." : "Change picture"}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs text-gray-700">
            <div><span className="font-bold text-gray-400 uppercase text-[10px] block">Date of Birth:</span> {profile.dob} ({ageFromDob(profile.dob)})</div>
            <div><span className="font-bold text-gray-400 uppercase text-[10px] block">Gender:</span> {profile.gender || "N/A"}</div>
            <div><span className="font-bold text-gray-400 uppercase text-[10px] block">Religion:</span> {profile.religion || "N/A"}</div>
            <div><span className="font-bold text-gray-400 uppercase text-[10px] block">Employment:</span> {profile.employment_status || "N/A"}</div>
            {showJoined && (
              <div><span className="font-bold text-gray-400 uppercase text-[10px] block">Joined:</span> {profile.created_at ? utcDateTime(profile.created_at) : "Unknown"}</div>
            )}
          </div>

          <div className="text-xs text-gray-700 pt-2 border-t border-gray-100">
            <span className="font-bold text-gray-400 uppercase text-[10px] block">Residential Address:</span>
            <span className="font-medium text-gray-900">{profile.address}</span>
          </div>

          <div className="space-y-3 border-t border-gray-100 pt-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Login details</p>
            <p className="text-[11px] text-gray-500">Passwords and 2FA PINs are stored hashed, so the current values cannot be shown. You can set a new password or PIN here.</p>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-gray-400">New password</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className="min-w-0 flex-1 rounded border border-gray-300 px-2 py-1.5 text-xs"
                  placeholder="At least 6 characters"
                />
                <button type="button" disabled={Boolean(busy)} onClick={() => void savePassword()} className="rounded bg-gray-900 px-3 py-1.5 text-[10px] font-bold uppercase text-white disabled:opacity-50">
                  {busy === "password" ? "Saving..." : "Save"}
                </button>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-gray-400">New 2FA PIN</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={pin}
                  onChange={(event) => setPin(event.target.value.replace(/\D/g, "").slice(0, 6))}
                  className="min-w-0 flex-1 rounded border border-gray-300 px-2 py-1.5 text-xs"
                  placeholder="6 digits"
                />
                <button type="button" disabled={Boolean(busy)} onClick={() => void savePin()} className="rounded bg-gray-900 px-3 py-1.5 text-[10px] font-bold uppercase text-white disabled:opacity-50">
                  {busy === "pin" ? "Saving..." : "Save"}
                </button>
              </div>
            </div>
            {notice && <p className="text-[11px] font-bold text-gray-700">{notice}</p>}
          </div>

          <div className="flex justify-between items-center pt-3 border-t border-gray-100 gap-2">
            <button
              type="button"
              onClick={onDelete}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded text-xs font-bold bg-scarlet hover:bg-scarlet-dark text-white shadow transition cursor-pointer"
            >
              <TrashMenuIcon className="h-3.5 w-3.5" />
              DELETE USER
            </button>
            <button type="button" onClick={onClose} className="px-6 py-2 rounded text-xs font-bold bg-brand hover:bg-brand-hover text-gray-900 shadow transition cursor-pointer">
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
