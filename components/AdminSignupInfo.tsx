"use client";

import { useEffect, useRef, useState } from "react";
import Handle, { isAdminUsername } from "@/components/AdminBadge";
import { gemBorderStyle } from "@/components/ProfileRanks";
import { TrashMenuIcon } from "@/components/ActionMenu";
import { compressImageFile } from "@/lib/imageUtils";
import { retireReplacedAvatar, saveProfilePhoto } from "@/lib/profilePhoto";
import { COUNTRIES } from "@/lib/countries";
import { EMPLOYMENT_STATUSES, RELIGIONS } from "@/lib/profileSetup";
import { utcDateTime } from "@/lib/utc";

function ageFromDob(dobString: string) {
  if (!dobString) return "N/A";
  const dob = new Date(dobString);
  if (isNaN(dob.getTime())) return dobString;
  const diff = Date.now() - dob.getTime();
  return Math.abs(new Date(diff).getUTCFullYear() - 1970);
}

type Field = { key: string; label: string; type?: string; options?: readonly string[]; wide?: boolean; secret?: string };

const FIELDS: Field[] = [
  { key: "first_name", label: "First Name" },
  { key: "last_name", label: "Last Name" },
  { key: "email", label: "Email", type: "email", wide: true },
  { key: "dob", label: "Date of Birth", type: "date" },
  { key: "gender", label: "Gender", options: ["Male", "Female"] },
  { key: "religion", label: "Religion", options: RELIGIONS },
  { key: "employment_status", label: "Employment", options: EMPLOYMENT_STATUSES },
  { key: "city", label: "City" },
  { key: "country", label: "Country", options: COUNTRIES },
  { key: "address", label: "Residential Address", wide: true },
  { key: "password", label: "Password", secret: "New password, at least 6 characters" },
  { key: "pin", label: "2FA PIN", secret: "New 6-digit PIN" },
];

export default function AdminSignupInfo({
  profile,
  supabase,
  showJoined,
  onClose,
  onDelete,
  onPhotoSaved,
  onSaved,
}: {
  profile: any;
  supabase: any;
  showJoined?: boolean;
  onClose: () => void;
  onDelete: () => void;
  onPhotoSaved?: (photoUrl: string) => void;
  onSaved?: (changes: Record<string, any>) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [photoUrl, setPhotoUrl] = useState(profile.photo_url || "");
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [info, setInfo] = useState<Record<string, any>>(profile);
  const [editing, setEditing] = useState("");
  const [draft, setDraft] = useState("");
  const [fieldError, setFieldError] = useState("");
  const [confirmPhoto, setConfirmPhoto] = useState(false);
  const adminTarget = isAdminUsername(profile.username);

  useEffect(() => {
    // Some lists load only part of the profile.
    let alive = true;
    void supabase.from("profiles").select("first_name, last_name, dob, gender, religion, employment_status, city, country").eq("id", profile.id).maybeSingle()
      .then(({ data }: { data: Record<string, any> | null }) => { if (alive && data) setInfo((current) => ({ ...current, ...data })); });
    return () => { alive = false; };
  }, [supabase, profile.id]);

  const startEdit = (key: string) => {
    setEditing(key);
    setDraft(String(info[key] || ""));
    setFieldError("");
  };

  const saveField = async (field: Field) => {
    if (field.secret) {
      const clean = draft.trim();
      const isPin = field.key === "pin";
      if (isPin ? !/^\d{6}$/.test(clean) : clean.length < 6) {
        setFieldError(isPin ? "PIN must be exactly 6 digits." : "Password must be at least 6 characters.");
        return;
      }
      setBusy(field.key);
      setFieldError("");
      const { error } = isPin
        ? await supabase.rpc("deez_admin_set_pin", { p_user_id: profile.user_id, p_pin: clean })
        : await supabase.rpc("deez_admin_set_password", { p_user_id: profile.user_id, p_password: clean });
      setBusy("");
      if (error) {
        setFieldError(error.message);
        return;
      }
      setDraft("");
      setEditing("");
      setNotice(`${field.label} updated.`);
      return;
    }
    setBusy(field.key);
    setFieldError("");
    const { data, error } = await supabase.rpc("deez_admin_edit_member", { p_profile_id: profile.id, p_field: field.key, p_value: draft });
    setBusy("");
    if (error) {
      setFieldError(error.message);
      return;
    }
    setInfo((current) => ({ ...current, ...data }));
    onSaved?.(data);
    setEditing("");
    setNotice(`${field.label} updated.`);
  };

  const deletePhoto = async () => {
    setBusy("delete-photo");
    setNotice("");
    const { data, error } = await supabase.rpc("deez_admin_delete_photo", { p_profile_id: profile.id });
    if (!error) {
      await retireReplacedAvatar(supabase, data || photoUrl, "").catch(() => {});
      setPhotoUrl("");
      onPhotoSaved?.("");
      onSaved?.({ photo_url: null });
    }
    setBusy("");
    setConfirmPhoto(false);
    setNotice(error ? error.message : "Profile picture deleted.");
  };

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

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-[200]">
      <div className="bg-white rounded-xl shadow-2xl border border-gray-200 w-full max-w-lg overflow-hidden transition-all text-left">
        <div className="bg-[#000000] text-white p-4 flex justify-between items-center font-bold">
          <h3 className="text-base font-bold text-white">
            Signup Info: {info.first_name} {info.last_name}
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
              <p><span className="font-bold text-gray-400 uppercase text-[10px]">Username:</span> <Handle name={profile.username} /></p>
              {showJoined && (
                <p><span className="font-bold text-gray-400 uppercase text-[10px]">Joined:</span> {profile.created_at ? utcDateTime(profile.created_at) : "Unknown"}</p>
              )}
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(event) => void changePhoto(event.target.files?.[0])} />
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  disabled={Boolean(busy)}
                  onClick={() => fileRef.current?.click()}
                  className="cursor-pointer rounded bg-brand px-2 py-1 text-[10px] font-bold uppercase text-gray-900 disabled:opacity-50"
                >
                  {busy === "photo" ? "Saving photo..." : "Change picture"}
                </button>
                {photoUrl && !confirmPhoto && (
                  <button
                    type="button"
                    disabled={Boolean(busy)}
                    onClick={() => setConfirmPhoto(true)}
                    className="cursor-pointer rounded bg-scarlet px-2 py-1 text-[10px] font-bold uppercase text-white hover:bg-scarlet-dark disabled:opacity-50"
                  >
                    Delete picture
                  </button>
                )}
              </div>
              {confirmPhoto && (
                <div className="space-y-1.5 pt-1">
                  <p className="text-[11px] font-bold text-gray-700">
                    Delete this picture from the profile and gallery?{adminTarget ? "" : " The member will be asked to upload a new one."}
                  </p>
                  <div className="flex gap-2">
                    <button type="button" disabled={Boolean(busy)} onClick={() => void deletePhoto()} className="cursor-pointer rounded bg-scarlet px-2 py-1 text-[10px] font-bold uppercase text-white hover:bg-scarlet-dark disabled:opacity-50">
                      {busy === "delete-photo" ? "Deleting..." : "Yes, delete"}
                    </button>
                    <button type="button" disabled={Boolean(busy)} onClick={() => setConfirmPhoto(false)} className="cursor-pointer rounded border border-gray-300 px-2 py-1 text-[10px] font-bold uppercase text-gray-700 disabled:opacity-50">
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-x-4 gap-y-3 text-xs text-gray-700">
            {FIELDS.map((field) => {
              const value = String(info[field.key] || "");
              const open = editing === field.key;
              const locked = field.key === "email" && adminTarget;
              const input = "min-w-0 flex-1 rounded border border-gray-300 bg-white px-2 py-1 text-xs text-gray-900";
              return (
                <div key={field.key} className={field.wide || open ? "col-span-2" : "min-w-0"}>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-gray-400 uppercase text-[10px]">{field.label}:</span>
                    {!open && !locked && (
                      <button type="button" disabled={Boolean(busy)} onClick={() => startEdit(field.key)} aria-label={`Edit ${field.label}`} className="cursor-pointer text-[10px] font-bold text-blue-600 hover:underline disabled:opacity-50">
                        Edit
                      </button>
                    )}
                  </div>
                  {open ? (
                    <form className="mt-1" onSubmit={(event) => { event.preventDefault(); void saveField(field); }} onKeyDown={(event) => { if (event.key === "Escape") setEditing(""); }}>
                      <div className="flex gap-2">
                        {field.options ? (
                          <select autoFocus required aria-label={field.label} value={draft} onChange={(event) => setDraft(event.target.value)} className={input}>
                            <option value="" disabled>Choose...</option>
                            {value && !field.options.includes(value) && <option value={value}>{value}</option>}
                            {field.options.map((option) => <option key={option} value={option}>{option}</option>)}
                          </select>
                        ) : (
                          <input
                            autoFocus
                            required
                            type={field.type ?? "text"}
                            aria-label={field.label}
                            placeholder={field.secret}
                            autoComplete="off"
                            inputMode={field.key === "pin" ? "numeric" : undefined}
                            maxLength={field.key === "pin" ? 6 : undefined}
                            value={draft}
                            onChange={(event) => setDraft(field.key === "pin" ? event.target.value.replace(/\D/g, "").slice(0, 6) : event.target.value)}
                            className={input}
                          />
                        )}
                        <button type="submit" disabled={Boolean(busy)} className="cursor-pointer rounded bg-gray-900 px-3 py-1 text-[10px] font-bold uppercase text-white disabled:opacity-50">
                          {busy === field.key ? "Saving..." : "Save"}
                        </button>
                        <button type="button" disabled={Boolean(busy)} onClick={() => setEditing("")} className="cursor-pointer rounded border border-gray-300 px-2 py-1 text-[10px] font-bold uppercase text-gray-700 disabled:opacity-50">
                          Cancel
                        </button>
                      </div>
                      {fieldError && <p role="alert" className="mt-1 text-[11px] font-bold text-scarlet">{fieldError}</p>}
                    </form>
                  ) : (
                    <span className="font-medium break-words text-gray-900">{field.secret ? "••••••" : value ? (field.key === "dob" ? `${value} (${ageFromDob(value)})` : value) : "N/A"}</span>
                  )}
                </div>
              );
            })}
          </div>

          {notice && <p role="status" className="text-[11px] font-bold text-gray-700">{notice}</p>}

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
