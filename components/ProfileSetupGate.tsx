"use client";

import { useEffect, useState } from "react";
import ProfileDetailsDialog from "@/components/ProfileDetailsDialog";
import { profileNeedsDetails } from "@/lib/profileSetup";

type SetupProfile = {
  id: string;
  username: string;
  user_id?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  dob?: string | null;
  religion?: string | null;
  city?: string | null;
  country?: string | null;
  employment_status?: string | null;
  photo_url?: string | null;
};

export default function ProfileSetupGate({
  username,
  supabase,
}: {
  username: string;
  supabase: {
    from: (table: string) => any;
    storage: { from: (bucket: string) => any };
    auth: { getSession: () => Promise<any> };
    rpc: (fn: string, args?: Record<string, unknown>) => any;
  };
}) {
  const [profile, setProfile] = useState<SetupProfile | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const { data } = await supabase
        .from("profiles")
        .select("id, username, user_id, first_name, last_name, dob, religion, city, country, employment_status, photo_url")
        .eq("username", username)
        .maybeSingle();
      if (!cancelled) setProfile(data || null);
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [username, supabase]);

  if (!profile || !profileNeedsDetails(profile)) return null;

  return (
    <ProfileDetailsDialog
      open
      profileId={profile.id}
      username={profile.username}
      userId={profile.user_id}
      photoUrl={profile.photo_url}
      firstName={profile.first_name}
      lastName={profile.last_name}
      dob={profile.dob}
      religion={profile.religion}
      city={profile.city}
      country={profile.country}
      employment={profile.employment_status}
      supabase={supabase}
      onSaved={() => {
        void Promise.resolve(supabase.rpc("deez_begin_membership")).finally(() => {
          window.location.reload();
        });
      }}
    />
  );
}
