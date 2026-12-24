"use client";

import { useEffect, useState, useCallback } from "react";
import Handle from "@/components/AdminBadge";
import { createBrowserClient } from "@supabase/ssr";
import { readSession } from "@/lib/authSession";
import { useRouter } from "next/navigation";
import { openPayDialog } from "@/components/PaySomeone";
import { gemBorderStyle } from "@/components/ProfileRanks";
import { openSiteNotice } from "@/components/SiteNotice";
import { withPrivateInfo } from "@/lib/socialUpgrade";
import { utcDateTime } from "@/lib/utc";
import { TrashMenuIcon } from "@/components/ActionMenu";

interface Profile {
  id: string;
  user_id: string;
  username: string;
  balance_cents?: number;
  first_name: string;
  last_name: string;
  dob: string;
  address: string;
  email: string;
  mobile_phone: string | null;
  gender: string | null;
  religion: string | null;
  employment_status: string | null;
  photo_url: string | null;
  is_approved: boolean;
  created_at: string | null;
}

interface ConfirmModalState {
  isOpen: boolean;
  type: "reject" | "cancel" | "remove" | "delete_user" | null;
  relationId: string | null;
  targetName: string | null;
  targetUserId?: string | null;
}

export default function AdminDashboard() {
  const router = useRouter();
  const supabase = createBrowserClient(
    "https://bucijzexpxsuxvsnwwyu.supabase.co",
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ1Y2lqemV4cHhzdXh2c253d3l1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODg5MzM2NjAsImV4cCI6MjEwNDUwOTY2MH0.Gr34yXf6UDlZq54nEKZAvaUCnfXla26LoVSH3YY5u1M"
  );

  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [members, setMembers] = useState<Profile[]>([]);
  const [error, setError] = useState("");
  const [deleteLoadingUserId, setDeleteLoadingUserId] = useState<string | null>(null);

  // Admin Signup Info Modal State
  const [adminModalProfile, setAdminModalProfile] = useState<any | null>(null);

  const [confirmModal, setConfirmModal] = useState<ConfirmModalState>({
    isOpen: false,
    type: null,
    relationId: null,
    targetName: null,
    targetUserId: null,
  });

  const calculateAge = (dobString: string) => {
    if (!dobString) return "N/A";
    const dob = new Date(dobString);
    if (isNaN(dob.getTime())) return dobString;
    const diff = Date.now() - dob.getTime();
    const ageDate = new Date(diff);
    return Math.abs(ageDate.getUTCFullYear() - 1970);
  };

  const fetchMembers = useCallback(async () => {
    await supabase.from("profiles").update({ is_approved: true }).eq("is_approved", false);

    const { data, error } = await supabase
      .from("profiles")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      setError("Failed to load member signups: " + error.message);
    } else {
      setMembers(data || []);
      setError("");
    }
  }, [supabase]);

  const checkAdminAndFetch = useCallback(async () => {
    setLoading(true);
    const session = await readSession(supabase);
    if (!session) {
      router.push("/login");
      return;
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("username")
      .eq("user_id", session.user.id)
      .single();

    if (!profile || profile.username.toLowerCase() !== "kingdavid") {
      setError("Access Denied. Authorized KingDavid administrative clearance required.");
      setIsAdmin(false);
      setLoading(false);
      return;
    }

    setIsAdmin(true);
    await fetchMembers();
    setLoading(false);
  }, [router, supabase, fetchMembers]);

  useEffect(() => {
    checkAdminAndFetch();
  }, [checkAdminAndFetch]);

  // Realtime listener for instant application queue updates (Accept/Reject syncs automatically)
  useEffect(() => {
    if (!isAdmin) return;

    const channel = supabase
      .channel("admin-signups-sync")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "profiles" },
        () => {
          fetchMembers();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [isAdmin, supabase, fetchMembers]);

  const executeDeleteUserFull = async () => {
    if (!confirmModal.targetUserId || confirmModal.type !== "delete_user") return;
    const userIdToDelete = confirmModal.targetUserId;
    setConfirmModal({ isOpen: false, type: null, relationId: null, targetName: null, targetUserId: null });
    setDeleteLoadingUserId(userIdToDelete);

    try {
      const { data: targetProfile } = await supabase
        .from("profiles")
        .select("username, photo_url")
        .eq("user_id", userIdToDelete)
        .single();

      if (targetProfile) {
        const uName = targetProfile.username;

        if (targetProfile.photo_url) {
          try {
            const pathParts = targetProfile.photo_url.split('/profile-photos/');
            if (pathParts.length > 1) {
              await supabase.storage.from('profile-photos').remove([pathParts[1]]);
            }
          } catch (storageErr) {
            console.error("Storage removal error:", storageErr);
          }
        }

        await supabase.from("friendships").delete().or(`sender_username.eq.${uName},receiver_username.eq.${uName}`);

        const { data: userPosts } = await supabase.from("posts").select("id").eq("username", uName);
        if (userPosts && userPosts.length > 0) {
          const pIds = userPosts.map(p => p.id);
          await supabase.from("post_likes").delete().in("post_id", pIds);
          await supabase.from("post_comments").delete().in("post_id", pIds);
          await supabase.from("posts").delete().eq("username", uName);
        }
        await supabase.from("post_likes").delete().eq("username", uName);
        await supabase.from("post_comments").delete().eq("username", uName);
        await supabase.from("posts").delete().ilike("profile_username", uName);
        await supabase.from("profile_gallery").delete().ilike("profile_username", uName);

        await supabase.from("profiles").delete().eq("user_id", userIdToDelete);
      }

      const { error: rpcError } = await supabase.rpc("admin_delete_user", { target_user_id: userIdToDelete });
      if (rpcError) {
        openSiteNotice("Couldn't delete user", "Auth user deletion failed: " + rpcError.message);
      }

      await fetchMembers();
    } catch (err: any) {
      openSiteNotice("Couldn't delete user", "Failed to delete user entirely: " + (err.message || err));
    } finally {
      setDeleteLoadingUserId(null);
    }
  };

  const signupDays = Array.from({ length: 14 }, (_, index) => {
    const now = new Date();
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - (13 - index)));
  });
  const signupCounts = signupDays.map((day) => {
    const next = new Date(day);
    next.setUTCDate(next.getUTCDate() + 1);
    return members.filter((member) => {
      if (!member.created_at) return false;
      const joined = new Date(member.created_at).getTime();
      return joined >= day.getTime() && joined < next.getTime();
    }).length;
  });
  const peakSignups = Math.max(1, ...signupCounts);
  const newestMembers = [...members].sort((a, b) => {
    const aTime = a.created_at ? new Date(a.created_at).getTime() : 0;
    const bTime = b.created_at ? new Date(b.created_at).getTime() : 0;
    return bTime - aTime;
  });

  if (loading) {
    return (
      <div className="py-20 text-center text-xs font-bold uppercase tracking-wider text-gray-500">
        Verifying Administrative Clearance...
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="bg-white rounded-2xl shadow-xl p-8 max-w-md mx-auto text-center space-y-4 my-12">
        <div className="w-12 h-12 bg-scarlet-100 text-scarlet rounded-full flex items-center justify-center mx-auto font-bold text-lg">!</div>
        <h1 className="text-lg font-black text-gray-900 uppercase">Unauthorized Access</h1>
        <p className="text-xs text-gray-500">{error}</p>
        <button
          onClick={() => router.push("/")}
          className="w-full py-3 rounded-xl bg-slate-900 text-white text-xs font-bold uppercase tracking-wider hover:bg-slate-800 transition cursor-pointer"
        >
          Return to Dashboard
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl shadow-xl border border-gray-200 p-6 space-y-5">
        <div className="flex justify-between items-center border-b border-gray-100 pb-4">
          <div>
            <h2 className="text-sm font-black text-gray-900 uppercase tracking-wide">New member signups</h2>
            <p className="text-[11px] text-gray-500 mt-1">{members.length} members. New accounts are active as soon as they join.</p>
          </div>
          <button
            onClick={fetchMembers}
            className="text-xs text-[#a16207] font-bold hover:underline cursor-pointer uppercase tracking-wider"
          >
            Refresh
          </button>
        </div>

        <div>
          <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400 mb-3">Signups per day, last 14 days</p>
          <div className="flex items-end gap-1.5 h-36">
            {signupDays.map((day, index) => {
              const count = signupCounts[index];
              const height = Math.max(count === 0 ? 4 : 8, Math.round((count / peakSignups) * 100));
              return (
                <div key={day.toISOString()} className="flex-1 flex flex-col items-center justify-end h-full gap-1">
                  <span className="text-[10px] font-bold text-gray-700">{count}</span>
                  <div className="w-full rounded-t bg-brand" style={{ height: `${height}%` }} title={`${count} on ${day.toLocaleDateString("en-AU", { timeZone: "UTC" })}`} />
                  <span className="text-[9px] text-gray-400">{day.toLocaleDateString("en-AU", { timeZone: "UTC", day: "numeric", month: "short" })}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="bg-white rounded-2xl shadow-xl border border-gray-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-100">
          <h2 className="text-sm font-black text-gray-900 uppercase tracking-wide">Newest members</h2>
        </div>
        {newestMembers.length === 0 ? (
          <p className="px-6 py-10 text-center text-xs text-gray-400">No members yet.</p>
        ) : (
          <div className="divide-y divide-gray-100">
            {newestMembers.map((user) => {
              const isFemaleUser = user.gender?.toLowerCase() === "female";
              const joined = user.created_at ? utcDateTime(user.created_at) : "Unknown";
              const deleting = deleteLoadingUserId === user.user_id;
              return (
                <div key={user.id || user.user_id} className="flex items-center gap-4 px-6 py-4">
                  <button type="button" onClick={() => withPrivateInfo(supabase, user).then(setAdminModalProfile)} style={gemBorderStyle(user.balance_cents)} className="w-12 h-12 rounded-lg bg-gray-100 border-[3px] overflow-hidden shrink-0 cursor-pointer">
                    {user.photo_url ? (
                      <img src={user.photo_url} alt="" className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-[10px] text-gray-400">No photo</span>
                    )}
                  </button>
                  <div className="min-w-0 flex-1 text-left">
                    <button type="button" onClick={() => withPrivateInfo(supabase, user).then(setAdminModalProfile)} className={`text-xs font-black uppercase px-2 py-0.5 rounded cursor-pointer ${isFemaleUser ? "bg-pink-200 text-gray-900" : "bg-blue-200 text-gray-900"}`}>
                      {user.first_name} {user.last_name}
                    </button>
                    <button type="button" onClick={() => openPayDialog(user.username)} className="text-xs font-mono text-[#a16207] font-bold mt-1 cursor-pointer hover:underline"><Handle name={user.username} /></button>
                    <p className="text-[11px] text-gray-500 mt-0.5">Joined {joined}</p>
                  </div>
                  <button
                    type="button"
                    disabled={deleting || user.username?.toLowerCase() === "kingdavid"}
                    onClick={() => setConfirmModal({
                      isOpen: true,
                      type: "delete_user",
                      relationId: null,
                      targetName: user.username,
                      targetUserId: user.user_id,
                    })}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded text-xs font-bold bg-scarlet hover:bg-scarlet-dark text-white shadow transition cursor-pointer disabled:opacity-40"
                  >
                    <TrashMenuIcon className="h-3.5 w-3.5" />
                    {deleting ? "Deleting..." : "Delete"}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ADMIN SIGNUP INFO MODAL */}
      {adminModalProfile && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl shadow-2xl border border-gray-200 w-full max-w-lg overflow-hidden transition-all text-left">
            <div className="bg-[#000000] text-white p-4 flex justify-between items-center font-bold">
              <h3 className="text-base font-bold text-white">
                Signup Info: {adminModalProfile.first_name} {adminModalProfile.last_name}
              </h3>
              <button
                onClick={() => setAdminModalProfile(null)}
                className="text-gray-400 hover:text-white text-lg leading-none cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="h-1 bg-brand" />

            <div className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
              <div className="flex items-center gap-4 pb-4 border-b border-gray-100">
                <div style={gemBorderStyle(adminModalProfile?.balance_cents)} className="w-20 h-24 rounded-lg bg-gray-100 border-[3px] overflow-hidden shrink-0 flex items-center justify-center">
                  {adminModalProfile.photo_url ? (
                    <img src={adminModalProfile.photo_url} alt="Profile" className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-[10px] text-gray-400">No Photo</span>
                  )}
                </div>
                <div className="space-y-1 text-xs">
                  <p><span className="font-bold text-gray-400 uppercase text-[10px]">Full Name:</span> {adminModalProfile.first_name} {adminModalProfile.last_name}</p>
                  <p><span className="font-bold text-gray-400 uppercase text-[10px]">Username:</span> <Handle name={adminModalProfile.username} /></p>
                  <p><span className="font-bold text-gray-400 uppercase text-[10px]">Email:</span> {adminModalProfile.email}</p>
                  <p><span className="font-bold text-gray-400 uppercase text-[10px]">Mobile Phone:</span> {adminModalProfile.mobile_phone || "N/A"}</p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs text-gray-700">
                <div><span className="font-bold text-gray-400 uppercase text-[10px] block">Date of Birth:</span> {adminModalProfile.dob} ({calculateAge(adminModalProfile.dob)})</div>
                <div><span className="font-bold text-gray-400 uppercase text-[10px] block">Gender:</span> {adminModalProfile.gender || "N/A"}</div>
                <div><span className="font-bold text-gray-400 uppercase text-[10px] block">Religion:</span> {adminModalProfile.religion || "N/A"}</div>
                <div><span className="font-bold text-gray-400 uppercase text-[10px] block">Employment:</span> {adminModalProfile.employment_status || "N/A"}</div>
                <div><span className="font-bold text-gray-400 uppercase text-[10px] block">Joined:</span> {adminModalProfile.created_at ? utcDateTime(adminModalProfile.created_at) : "Unknown"}</div>
              </div>

              <div className="text-xs text-gray-700 pt-2 border-t border-gray-100">
                <span className="font-bold text-gray-400 uppercase text-[10px] block">Residential Address:</span>
                <span className="font-medium text-gray-900">{adminModalProfile.address}</span>
              </div>

              <div className="flex justify-between items-center pt-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => {
                    const profToDel = adminModalProfile;
                    setAdminModalProfile(null);
                    setConfirmModal({
                      isOpen: true,
                      type: "delete_user",
                      relationId: null,
                      targetName: profToDel.username,
                      targetUserId: profToDel.user_id,
                    });
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded text-xs font-bold bg-scarlet hover:bg-scarlet-dark text-white shadow transition cursor-pointer"
                >
                  <TrashMenuIcon className="h-3.5 w-3.5" />
                  DELETE USER
                </button>
                <button
                  type="button"
                  onClick={() => setAdminModalProfile(null)}
                  className="px-6 py-2 rounded text-xs font-bold bg-brand hover:bg-brand-hover text-gray-900 shadow transition cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CUSTOM CONFIRMATION MODAL */}
      {confirmModal.isOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl shadow-2xl border border-gray-200 w-full max-w-md overflow-hidden transition-all text-left">
            <div className="bg-[#000000] text-white p-4 flex justify-between items-center font-bold">
              <h3 className="text-base font-bold text-white">
                Delete User Entirely
              </h3>
              <button
                onClick={() => setConfirmModal({ isOpen: false, type: null, relationId: null, targetName: null, targetUserId: null })}
                className="text-gray-400 hover:text-white text-lg leading-none cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="h-1 bg-brand" />

            <div className="p-5 space-y-4">
              <div className="bg-scarlet-50 border border-scarlet-200 rounded-lg p-3.5 text-xs text-scarlet-800 leading-relaxed">
                Are you sure you want to completely delete @<strong>{confirmModal.targetName}</strong>? This will reset all profile, wall, and account data entirely while preserving transaction records.
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setConfirmModal({ isOpen: false, type: null, relationId: null, targetName: null, targetUserId: null })}
                  className="w-1/2 py-2.5 rounded text-sm font-semibold border border-gray-300 hover:bg-gray-100 transition cursor-pointer text-gray-700"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={executeDeleteUserFull}
                  className="w-1/2 py-2.5 rounded text-sm font-bold bg-scarlet hover:bg-scarlet-dark text-white shadow transition cursor-pointer"
                >
                  Confirm Delete
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}