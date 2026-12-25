"use client";

import { useEffect, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { COUNTRIES } from "@/lib/countries";
import { compressImageFile } from "@/lib/imageUtils";
import { snapshotImageFile } from "@/lib/profileGallery";
import { saveProfilePhoto } from "@/lib/profilePhoto";
import { EMPLOYMENT_STATUSES, RELIGIONS } from "@/lib/profileSetup";
import { lockPageScroll } from "@/lib/scrollLock";

const NAME_OK = /^[a-zA-Z\s'-]+$/;
const STEPS = ["Photo", "Name", "About you", "Location", "Employment"] as const;
const MONTHS = [
  { value: "01", name: "January" },
  { value: "02", name: "February" },
  { value: "03", name: "March" },
  { value: "04", name: "April" },
  { value: "05", name: "May" },
  { value: "06", name: "June" },
  { value: "07", name: "July" },
  { value: "08", name: "August" },
  { value: "09", name: "September" },
  { value: "10", name: "October" },
  { value: "11", name: "November" },
  { value: "12", name: "December" },
];

function ageFromDob(dob: string) {
  const selected = new Date(dob);
  const today = new Date();
  const todayUtc = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  const bornUtc = Date.UTC(selected.getUTCFullYear(), selected.getUTCMonth(), selected.getUTCDate());
  if (Number.isNaN(selected.getTime()) || bornUtc > todayUtc) return null;
  let age = today.getUTCFullYear() - selected.getUTCFullYear();
  const month = today.getUTCMonth() - selected.getUTCMonth();
  if (month < 0 || (month === 0 && today.getUTCDate() < selected.getUTCDate())) age -= 1;
  return age;
}

function splitDob(dob?: string | null) {
  const match = String(dob || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return { day: "", month: "", year: "" };
  return { year: match[1], month: match[2], day: match[3] };
}

export default function ProfileDetailsDialog({
  open,
  profileId,
  username,
  userId,
  photoUrl,
  firstName: savedFirstName,
  lastName: savedLastName,
  dob: savedDob,
  religion: savedReligion,
  city: savedCity,
  country: savedCountry,
  employment: savedEmployment,
  onSaved,
  supabase,
}: {
  open: boolean;
  profileId: string;
  username: string;
  userId?: string | null;
  photoUrl?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  dob?: string | null;
  religion?: string | null;
  city?: string | null;
  country?: string | null;
  employment?: string | null;
  onSaved: (details: { first_name: string; last_name: string; dob: string; religion: string; city: string; country: string; employment_status: string; photo_url: string }) => void;
  supabase: {
    from: (table: string) => any;
    storage: { from: (bucket: string) => any };
    auth: { getSession: () => Promise<any> };
  };
}) {
  const [step, setStep] = useState(0);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [dobDay, setDobDay] = useState("");
  const [dobMonth, setDobMonth] = useState("");
  const [dobYear, setDobYear] = useState("");
  const [religion, setReligion] = useState("");
  const [city, setCity] = useState("");
  const [country, setCountry] = useState("Australia");
  const [employment, setEmployment] = useState("");
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const currentYear = new Date().getUTCFullYear();
  const years = Array.from({ length: 100 }, (_, i) => String(currentYear - 18 - i));
  const days = Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, "0"));

  useEffect(() => {
    if (!open) return;
    const dob = splitDob(savedDob);
    setStep(0);
    setFirstName(String(savedFirstName || "").trim());
    setLastName(String(savedLastName || "").trim());
    setDobDay(dob.day);
    setDobMonth(dob.month);
    setDobYear(dob.year);
    setReligion(String(savedReligion || "").trim());
    setCity(String(savedCity || "").trim());
    setCountry(String(savedCountry || "").trim() || "Australia");
    setEmployment(String(savedEmployment || "").trim());
    setPhotoFile(null);
    setPhotoPreview(photoUrl || null);
    setPhotoBusy(false);
    setError("");
    setSaving(false);
  }, [open, photoUrl, savedFirstName, savedLastName, savedDob, savedReligion, savedCity, savedCountry, savedEmployment]);

  useEffect(() => {
    if (!open) return;
    return lockPageScroll();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const blockEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("keydown", blockEscape, true);
    return () => window.removeEventListener("keydown", blockEscape, true);
  }, [open]);

  if (!open) return null;

  const fieldClass = "w-full rounded border border-gray-300 bg-white p-2 text-xs font-medium text-gray-900 focus:border-brand focus:outline-none";

  const checkStep = (index: number) => {
    if (index === 0) {
      if (!photoFile && !photoUrl) return "Please add a profile photo.";
      return "";
    }
    if (index === 1) {
      const first = firstName.trim();
      const last = lastName.trim();
      if (!first || !last) return "Please enter your first and last name.";
      if (!NAME_OK.test(first) || !NAME_OK.test(last)) return "First and last names cannot contain numbers or special symbols.";
      return "";
    }
    if (index === 2) {
      const dob = dobDay && dobMonth && dobYear ? `${dobYear}-${dobMonth}-${dobDay}` : "";
      if (!dob || !religion) return "Please enter your date of birth and religion.";
      const age = ageFromDob(dob);
      if (age === null) return "Please enter a valid date of birth.";
      if (age < 18) return "You must be 18 or older to join DeezChats.";
      return "";
    }
    if (index === 3) {
      if (!city.trim() || !country) return "Please enter your city and country.";
      return "";
    }
    if (!employment) return "Please select your employment status.";
    return "";
  };

  const goNext = () => {
    if (photoBusy) return;
    const message = checkStep(step);
    if (message) {
      setError(message);
      return;
    }
    setError("");
    setStep((current) => Math.min(current + 1, STEPS.length - 1));
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (step < STEPS.length - 1) {
      goNext();
      return;
    }
    for (let index = 0; index < STEPS.length; index += 1) {
      const message = checkStep(index);
      if (message) {
        setStep(index);
        setError(message);
        return;
      }
    }
    const first = firstName.trim();
    const last = lastName.trim();
    const cityName = city.trim();
    const dob = `${dobYear}-${dobMonth}-${dobDay}`;
    setSaving(true);
    setError("");
    try {
      let savedPhoto = photoUrl || "";
      if (photoFile) {
        if (photoFile.size > 10 * 1024 * 1024) {
          setError("Profile picture size exceeds 10MB limit. Please choose a smaller image.");
          setSaving(false);
          return;
        }
        const compressedAvatar = await compressImageFile(photoFile, {
          maxSizeMB: 0.1,
          maxWidthOrHeight: 500,
        });
        const avatarType = compressedAvatar.type?.startsWith("image/") ? compressedAvatar.type : "image/jpeg";
        const avatarExt = avatarType.includes("png") ? "png" : avatarType.includes("webp") ? "webp" : "jpg";
        const filePath = `${username}/avatar-${Date.now()}.${avatarExt}`;
        const { error: uploadError } = await supabase.storage
          .from("profile-photos")
          .upload(filePath, compressedAvatar, { contentType: avatarType, upsert: true });
        if (uploadError) throw uploadError;
        const { data: { publicUrl } } = supabase.storage.from("profile-photos").getPublicUrl(filePath);
        savedPhoto = await saveProfilePhoto(supabase, { user_id: userId, username }, publicUrl);
      }
      const { error: profileError } = await supabase
        .from("profiles")
        .update({ first_name: first, last_name: last, dob, religion, city: cityName, country, employment_status: employment })
        .eq("id", profileId);
      if (profileError) {
        setError(profileError.message || "Could not save your details.");
        setSaving(false);
        return;
      }
      await supabase
        .from("profile_private")
        .update({ address: `${cityName}, ${country}` })
        .eq("profile_id", profileId);
      onSaved({ first_name: first, last_name: last, dob, religion, city: cityName, country, employment_status: employment, photo_url: savedPhoto });
    } catch (err: any) {
      const message = String(err?.message || "");
      setError(/could not be read|NotReadableError/i.test(message) || err?.name === "NotReadableError"
        ? "That photo could not be read. Please choose it again."
        : message || "Could not save your details.");
    }
    setSaving(false);
  };

  return createPortal(
    <div className="fixed inset-0 z-[2100] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div className="max-h-[90vh] w-full max-w-sm overflow-y-auto rounded-xl border border-gray-200 bg-white text-left shadow-2xl">
        <div className="bg-black p-4 font-bold text-white">
          <h3 className="text-base font-bold text-white">Your details</h3>
          <p className="mt-1 text-[11px] font-semibold text-gray-300">
            Step {step + 1} of {STEPS.length}: {STEPS[step]}
          </p>
        </div>
        <div className="h-1 bg-brand" />
        <form onSubmit={(event) => void save(event)} className="profile-details-form space-y-4 p-5">
          <p className="text-xs font-medium leading-relaxed text-gray-600">
            Please complete these details to use DeezChats.
          </p>
          {error && (
            <div className="rounded border border-scarlet-800 bg-scarlet-950/10 p-3 text-xs font-medium text-scarlet">
              {error}
            </div>
          )}
          {step === 0 && (
            <div className="flex flex-col items-center">
              <label className="mb-1 block text-[11px] font-bold uppercase text-gray-700">Profile photo</label>
              <label className="relative flex h-28 w-24 cursor-pointer items-center justify-center overflow-hidden rounded-lg border border-gray-300 bg-white">
                {photoPreview ? (
                  <img src={photoPreview} alt="Profile preview" className="h-full w-full object-cover" />
                ) : (
                  <span className="px-2 text-center text-[10px] font-semibold text-gray-500">Upload photo</span>
                )}
                <input
                  type="file"
                  accept="image/*"
                  className="absolute inset-0 cursor-pointer opacity-0"
                  onChange={(event) => {
                    const input = event.target;
                    const file = input.files?.[0];
                    if (!file) return;
                    setPhotoBusy(true);
                    setError("");
                    void snapshotImageFile(file)
                      .then((snapshot) => {
                        setPhotoFile(snapshot);
                        setPhotoPreview((current) => {
                          if (current?.startsWith("blob:")) URL.revokeObjectURL(current);
                          return URL.createObjectURL(snapshot);
                        });
                      })
                      .catch(() => {
                        setPhotoFile(null);
                        setError("That photo could not be read. Please choose it again.");
                      })
                      .finally(() => {
                        input.value = "";
                        setPhotoBusy(false);
                      });
                  }}
                />
              </label>
            </div>
          )}
          {step === 1 && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[11px] font-bold uppercase text-gray-700">First name</label>
                <input type="text" value={firstName} onChange={(event) => setFirstName(event.target.value)} className={fieldClass} />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold uppercase text-gray-700">Last name</label>
                <input type="text" value={lastName} onChange={(event) => setLastName(event.target.value)} className={fieldClass} />
              </div>
            </div>
          )}
          {step === 2 && (
            <>
              <div>
                <label className="mb-1 block text-[11px] font-bold uppercase text-gray-700">Date of birth</label>
                <div className="grid grid-cols-3 gap-2">
                  <select value={dobDay} onChange={(event) => setDobDay(event.target.value)} className={`${fieldClass} cursor-pointer`}>
                    <option value="">Day</option>
                    {days.map((day) => (
                      <option key={day} value={day}>{day}</option>
                    ))}
                  </select>
                  <select value={dobMonth} onChange={(event) => setDobMonth(event.target.value)} className={`${fieldClass} cursor-pointer`}>
                    <option value="">Month</option>
                    {MONTHS.map((month) => (
                      <option key={month.value} value={month.value}>{month.name}</option>
                    ))}
                  </select>
                  <select value={dobYear} onChange={(event) => setDobYear(event.target.value)} className={`${fieldClass} cursor-pointer`}>
                    <option value="">Year</option>
                    {years.map((year) => (
                      <option key={year} value={year}>{year}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold uppercase text-gray-700">Religion</label>
                <select value={religion} onChange={(event) => setReligion(event.target.value)} className={`${fieldClass} cursor-pointer`}>
                  <option value="">Select religion</option>
                  {RELIGIONS.map((name) => (
                    <option key={name} value={name}>{name}</option>
                  ))}
                </select>
              </div>
            </>
          )}
          {step === 3 && (
            <>
              <div>
                <label className="mb-1 block text-[11px] font-bold uppercase text-gray-700">City</label>
                <input type="text" value={city} onChange={(event) => setCity(event.target.value)} className={fieldClass} />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold uppercase text-gray-700">Country</label>
                <select value={country} onChange={(event) => setCountry(event.target.value)} className={`${fieldClass} cursor-pointer`}>
                  {COUNTRIES.map((name) => (
                    <option key={name} value={name}>{name}</option>
                  ))}
                </select>
              </div>
            </>
          )}
          {step === 4 && (
            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase text-gray-700">Employment</label>
              <select value={employment} onChange={(event) => setEmployment(event.target.value)} className={`${fieldClass} cursor-pointer`}>
                <option value="">Select employment</option>
                {EMPLOYMENT_STATUSES.map((name) => (
                  <option key={name} value={name}>{name}</option>
                ))}
              </select>
            </div>
          )}
          <div className="flex gap-2">
            {step > 0 && (
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setError("");
                  setStep((current) => Math.max(current - 1, 0));
                }}
                className="w-full cursor-pointer rounded border border-gray-300 bg-white py-2 text-xs font-bold text-gray-900 shadow-sm transition hover:bg-gray-50 disabled:opacity-50"
              >
                Back
              </button>
            )}
            <button
              type="submit"
              disabled={saving || photoBusy}
              className="w-full cursor-pointer rounded bg-brand py-2 text-xs font-bold text-gray-900 shadow transition hover:bg-brand-hover disabled:opacity-50"
            >
              {saving ? "Saving..." : photoBusy ? "Reading photo..." : step < STEPS.length - 1 ? "Next" : "Save details"}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
