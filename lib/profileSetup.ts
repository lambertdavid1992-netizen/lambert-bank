import { isAdminUsername } from "@/components/AdminBadge";

export const EMPLOYMENT_STATUSES = ["Employed", "Unemployed", "Student"];

export const RELIGIONS = [
  "Born Again",
  "Messianic",
  "Pentecostal",
  "Protestant",
  "Catholic",
  "Jewish",
  "Buddhist",
  "Muslim",
  "Agnostic",
  "Atheist/None",
  "Confused",
  "Open-Minded",
  "Other",
];

export function profileNeedsDetails(profile: {
  username?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  dob?: string | null;
  religion?: string | null;
  city?: string | null;
  country?: string | null;
  employment_status?: string | null;
  photo_url?: string | null;
} | null) {
  if (!profile?.username || isAdminUsername(profile.username)) return false;
  return ![profile.first_name, profile.last_name, profile.dob, profile.religion, profile.city, profile.country, profile.employment_status, profile.photo_url].every((value) => String(value || "").trim());
}
