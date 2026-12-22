import { mediaStorageRef } from "@/lib/imageUtils";

export async function loadAccountProfile(
  supabase: any,
  user: { id: string; email?: string | null }
): Promise<{ username: string; profile: any }> {
  const email = user.email?.toLowerCase() || "";
  const { data: byId } = await supabase.from("profiles").select("*").eq("user_id", user.id).maybeSingle();

  if (email === "admin@admin.com") {
    let row = byId;
    if (!row) {
      const { data: byName } = await supabase.from("profiles").select("*").ilike("username", "KingDavid").maybeSingle();
      row = byName;
    }
    return {
      username: "KingDavid",
      profile: { ...(row || {}), username: "KingDavid", is_approved: true },
    };
  }

  return { username: byId?.username || "", profile: byId };
}

export async function saveProfilePhoto(
  supabase: any,
  profile: { user_id?: string | null; username?: string | null },
  publicUrl: string
): Promise<string> {
  const { data: auth } = await supabase.auth.getSession();
  const userId = profile.user_id || auth.session?.user?.id;

  if (userId) {
    const byId = await supabase
      .from("profiles")
      .update({ photo_url: publicUrl })
      .eq("user_id", userId)
      .select("photo_url")
      .maybeSingle();
    if (!byId.error && byId.data?.photo_url) return byId.data.photo_url as string;
  }

  const username = profile.username || "";
  const byName = await supabase
    .from("profiles")
    .update({ photo_url: publicUrl })
    .ilike("username", username)
    .select("photo_url");
  const saved = Array.isArray(byName.data) ? byName.data[0] : byName.data;
  if (byName.error || !saved?.photo_url) {
    throw new Error(byName.error?.message || "Profile picture was not saved.");
  }
  return saved.photo_url as string;
}

/** Drop a previous avatar file. Gallery photos stay, even when one of them was the profile picture. */
export async function retireReplacedAvatar(
  supabase: { from: (table: string) => any; storage: { from: (bucket: string) => { remove: (paths: string[]) => Promise<unknown> } } },
  previousUrl: string | null | undefined,
  nextUrl: string
) {
  if (!previousUrl || previousUrl === nextUrl) return;
  const stored = mediaStorageRef(previousUrl);
  if (!stored || !/(^|\/)avatar-[^/]+$/.test(stored.path)) return;
  const { count } = await supabase
    .from("profile_gallery")
    .select("id", { count: "exact", head: true })
    .eq("image_url", previousUrl);
  if (count) return;
  await supabase.storage.from(stored.bucket).remove([stored.path]);
}
