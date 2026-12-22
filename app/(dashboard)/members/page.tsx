"use client";

import { useEffect, useState, useCallback } from "react";
import Handle, { atName } from "@/components/AdminBadge";
import { createBrowserClient } from "@supabase/ssr";
import { useRouter } from "next/navigation";
import { ageFromDob, isOnline, loadCard, PublicCard, pushAlert, withPrivateInfo } from "@/lib/socialUpgrade";
import { openPayDialog } from "@/components/PaySomeone";
import { gemBorderStyle } from "@/components/ProfileRanks";
import { openSiteNotice } from "@/components/SiteNotice";
import { readSession } from "@/lib/authSession";
import FastField from "@/components/FastField";
import { TrashMenuIcon } from "@/components/ActionMenu";
import {
  MORE_MATCHES_HINT,
  SEARCHING_TEXT,
  SEARCH_RESULT_LIMIT,
  cleanTextFilterInput,
  cleanUserSearchInput,
  moveHighlight,
  scrollHighlightIntoView,
  startsWithText,
  userSearchFilter,
  userSearchMatches,
  userSearchMissingText,
} from "@/lib/search";

function AddFriendCircle({ disabled, label, onClick }: { disabled?: boolean; label: string; onClick?: () => void }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full shadow-xs transition sm:h-7 sm:w-7 ${
        disabled ? "cursor-not-allowed bg-gray-300 text-gray-500" : "cursor-pointer bg-money text-white hover:bg-money-dark disabled:opacity-50"
      }`}
    >
      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 sm:h-4 sm:w-4" fill="none" stroke="currentColor" strokeWidth="2.75" strokeLinecap="round" aria-hidden="true">
        <path d="M12 5v14M5 12h14" />
      </svg>
    </button>
  );
}

interface ConfirmModalState {
  isOpen: boolean;
  type: "add" | "reject" | "cancel" | "remove" | "delete_user" | null;
  relationId: string | null;
  targetName: string | null;
  targetUserId?: string | null;
}

export default function MembersPage() {
  const router = useRouter();
  const supabase = createBrowserClient(
    "https://bucijzexpxsuxvsnwwyu.supabase.co",
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ1Y2lqemV4cHhzdXh2c253d3l1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODg5MzM2NjAsImV4cCI6MjEwNDUwOTY2MH0.Gr34yXf6UDlZq54nEKZAvaUCnfXla26LoVSH3YY5u1M"
  );

  const [members, setMembers] = useState<any[]>([]);
  const [cards, setCards] = useState<Record<string, PublicCard>>({});
  const [genderFilter, setGenderFilter] = useState("all");
  const [memberSearch, setMemberSearch] = useState("");
  const [searchActive, setSearchActive] = useState(0);
  const [onlineOnly, setOnlineOnly] = useState(false);
  const [cityQuery, setCityQuery] = useState("");
  const [interestQuery, setInterestQuery] = useState("");
  const [minAge, setMinAge] = useState(18);
  const [maxAge, setMaxAge] = useState(120);
  const [currentUsername, setCurrentUsername] = useState<string>("");
  const [isApproved, setIsApproved] = useState<boolean>(true);
  const [loading, setLoading] = useState(true);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [deleteLoadingUserId, setDeleteLoadingUserId] = useState<string | null>(null);

  // Admin Signup Info Modal State
  const [adminModalProfile, setAdminModalProfile] = useState<any | null>(null);

  // Custom Confirmation Modal State
  const [confirmModal, setConfirmModal] = useState<ConfirmModalState>({
    isOpen: false,
    type: null,
    relationId: null,
    targetName: null,
    targetUserId: null,
  });

  const isAdmin = currentUsername.toLowerCase() === "kingdavid";
  const openPhoto = (person: any, username: string) => {
    if (!username) return;
    if (isAdmin) withPrivateInfo(supabase, person).then(setAdminModalProfile);
    else router.push(`/user/${username}`);
  };

  const visibleMembers = [...members]
    .filter((member) => {
      const age = ageFromDob(member.dob);
      if (age !== null && (age < 18 || age < minAge || age > maxAge)) return false;
      if (genderFilter !== "all" && member.gender?.toLowerCase() !== genderFilter) return false;
      const card = cards[member.username.toLowerCase()];
      if (onlineOnly && !isOnline(card?.lastSeen)) return false;
      if (!startsWithText(member.city, cityQuery)) return false;
      if (interestQuery.trim() && !(card?.interests || []).some((item) => startsWithText(item, interestQuery))) return false;
      return true;
    });

  const searchActiveText = userSearchFilter(memberSearch) !== "";
  const searchMatches = searchActiveText
    ? members
        .filter((member) => userSearchMatches(member, memberSearch))
        .sort((a, b) => a.username.localeCompare(b.username))
    : [];
  const searchResults = searchMatches.slice(0, SEARCH_RESULT_LIMIT);

  const calculateAge = (dobString: string) => {
    if (!dobString) return "N/A";
    const dob = new Date(dobString);
    if (isNaN(dob.getTime())) return dobString;
    const diff = Date.now() - dob.getTime();
    const ageDate = new Date(diff);
    return Math.abs(ageDate.getUTCFullYear() - 1970);
  };

  const loadMembersData = useCallback(async (isInitial = false) => {
    const session = await readSession(supabase);
    const user = session?.user;
    if (!user) {
      router.push("/login");
      return;
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("username, is_approved")
      .eq("user_id", user.id)
      .single();

    if (!profile) return;
    const myUsername = profile.username;
    setCurrentUsername(myUsername);
    setIsApproved(true);

    const { data: friendships } = await supabase
      .from("friendships")
      .select("*")
      .or(`sender_username.eq.${myUsername},receiver_username.eq.${myUsername}`);

    const connectionMap = new Map<string, { id: string; status: string; sender: string }>(); 
    if (friendships) {
      for (const f of friendships) {
        const other = f.sender_username.toLowerCase() === myUsername.toLowerCase() 
          ? f.receiver_username.toLowerCase() 
          : f.sender_username.toLowerCase();
        connectionMap.set(other, { id: f.id, status: f.status, sender: f.sender_username });
      }
    }

    const { data: allProfiles } = await supabase
      .from("profiles")
      .select("*")

    if (allProfiles) {
      const filtered = allProfiles.filter((p) => p.username.toLowerCase() !== myUsername.toLowerCase());
      const enrichedMembers = filtered.map((m) => {
        const connection = connectionMap.get(m.username.toLowerCase());
        return {
          ...m,
          friendshipId: connection?.id || null,
          friendshipStatus: connection?.status || null,
          friendshipSender: connection?.sender || null,
        };
      });
      setMembers(enrichedMembers);
      const loaded: Record<string, PublicCard> = {};
      await Promise.all(enrichedMembers.map(async (member) => {
        loaded[member.username.toLowerCase()] = await loadCard(supabase, member.username);
      }));
      setCards(loaded);
    }

    if (isInitial) setLoading(false);
  }, [router, supabase]);

  useEffect(() => {
    loadMembersData(true);
  }, [loadMembersData]);

  // Realtime subscription replacing 3-second polling
  useEffect(() => {
    const channel = supabase
      .channel("members-realtime-sync")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "friendships" },
        () => {
          loadMembersData(false);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, loadMembersData]);

  const handleAddMember = async (targetUsername: string) => {
    if (actionLoadingId) return;

    setActionLoadingId(targetUsername);

    const { error } = await supabase.from("friendships").insert({
      sender_username: currentUsername,
      receiver_username: targetUsername,
      status: "pending",
    });

    if (error && error.code !== "23505") {
      openSiteNotice("Friend request", "Failed to send request: " + error.message);
    } else if (!error) {
      pushAlert(supabase, targetUsername, `${atName(currentUsername)} sent a friend request`, currentUsername);
    }

    await loadMembersData(false);
    setActionLoadingId(null);
  };

  const handleRemoveMember = (relationId: string, targetName: string) => {
    setConfirmModal({
      isOpen: true,
      type: "remove",
      relationId,
      targetName,
    });
  };

  const executeConfirmedAction = async () => {
    if (!confirmModal.relationId || !confirmModal.type) return;
    const relationId = confirmModal.relationId;
    const actionType = confirmModal.type;

    setConfirmModal({ isOpen: false, type: null, relationId: null, targetName: null, targetUserId: null });
    setActionLoadingId(relationId);

    const { error } = await supabase
      .from("friendships")
      .delete()
      .eq("id", relationId);

    if (error) {
      openSiteNotice("Friend request", `Failed to ${actionType} request: ` + error.message);
    } else {
      await loadMembersData(false);
    }
    setActionLoadingId(null);
  };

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
        await supabase.from("posts").delete().eq("username", uName);
        await supabase.from("post_likes").delete().eq("username", uName);
        await supabase.from("post_comments").delete().eq("username", uName);
        await supabase.from("posts").delete().ilike("profile_username", uName);
        await supabase.from("profile_gallery").delete().ilike("profile_username", uName);
        await supabase.from("profiles").delete().eq("user_id", userIdToDelete);
      }

      const { error: authError } = await supabase.rpc("admin_delete_user", { target_user_id: userIdToDelete });
      if (authError) {
        openSiteNotice("Couldn't delete user", "The member was removed, but the sign-in is still there: " + authError.message);
      }
      await loadMembersData(false);
    } catch (err: any) {
      openSiteNotice("Couldn't delete user", "Failed to delete user entirely: " + (err.message || err));
    } finally {
      setDeleteLoadingUserId(null);
    }
  };

  const handleAcceptRequest = async (relationId: string) => {
    if (actionLoadingId) return;

    setActionLoadingId(relationId);
    const { error } = await supabase
      .from("friendships")
      .update({ status: "accepted" })
      .eq("id", relationId);

    if (error) {
      openSiteNotice("Friend request", "Failed to accept request: " + error.message);
    } else {
      await loadMembersData(false);
    }
    setActionLoadingId(null);
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-lg border border-gray-200 shadow-sm overflow-hidden p-6 space-y-6">
        <div className="flex flex-wrap gap-2 text-[11px]">
          <select value={genderFilter} onChange={(e) => setGenderFilter(e.target.value)} className="border border-gray-200 rounded px-2 py-1">
            <option value="all">All genders</option>
            <option value="female">Women</option>
            <option value="male">Men</option>
          </select>
          <input type="number" min={18} value={minAge} onChange={(e) => setMinAge(Number(e.target.value) || 18)} className="w-16 border border-gray-200 rounded px-2 py-1" title="Minimum age" />
          <input type="number" min={18} value={maxAge} onChange={(e) => setMaxAge(Number(e.target.value) || 120)} className="w-16 border border-gray-200 rounded px-2 py-1" title="Maximum age" />
          <FastField value={cityQuery} clean={cleanTextFilterInput} onValue={setCityQuery} placeholder="City" className="border border-gray-200 rounded px-2 py-1" />
          <FastField value={interestQuery} clean={cleanTextFilterInput} onValue={setInterestQuery} placeholder="Interest" className="border border-gray-200 rounded px-2 py-1" />
          <label className="flex items-center gap-1"><input type="checkbox" checked={onlineOnly} onChange={(e) => setOnlineOnly(e.target.checked)} /> Online</label>
        </div>
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center border-b border-gray-100 pb-4 gap-4">
          <div>
            <h2 className="text-base font-bold text-gray-900 uppercase">Platform Members</h2>
            <p className="text-xs text-gray-500">Discover active members.</p>
          </div>
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
            <div className="relative w-full sm:w-72">
              <FastField
                type="text"
                value={memberSearch}
                clean={cleanUserSearchInput}
                onValue={(value) => {
                  setMemberSearch(value);
                  setSearchActive(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    setMemberSearch("");
                    return;
                  }
                  const next = moveHighlight(e.key, searchActive, searchResults.length);
                  if (next !== null) {
                    e.preventDefault();
                    setSearchActive(next);
                    scrollHighlightIntoView("members", next);
                  } else if (e.key === "Enter" && searchResults[searchActive]) {
                    e.preventDefault();
                    router.push(`/user/${searchResults[searchActive].username}`);
                  }
                }}
                placeholder="Search users..."
                autoComplete="off"
                spellCheck={false}
                className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:outline-none focus:border-brand font-medium bg-gray-50/50"
              />
              {searchActiveText && (
                <div data-search-list="members" className="absolute left-0 right-0 mt-1 bg-white border border-gray-200 rounded-lg shadow-xl z-20 max-h-64 overflow-y-auto">
                  {loading ? (
                    <p className="px-3 py-2.5 text-xs text-gray-400">{SEARCHING_TEXT}</p>
                  ) : searchResults.length === 0 ? (
                    <p className="px-3 py-2.5 text-xs text-gray-500">{userSearchMissingText(memberSearch)}</p>
                  ) : (
                    searchResults.map((u, index) => (
                      <div
                        key={u.username}
                        data-search-index={index}
                        onMouseEnter={() => setSearchActive(index)}
                        className={`flex items-center justify-between gap-2 px-3 py-2 text-xs ${index === searchActive ? "bg-amber-50" : "hover:bg-gray-50"}`}
                      >
                        <button type="button" onClick={() => router.push(`/user/${u.username}`)} className="flex min-w-0 items-center gap-2 text-left cursor-pointer">
                          <span className="h-7 w-7 shrink-0 overflow-hidden rounded-full border-2 bg-gray-200" style={gemBorderStyle(u.balance_cents)}>
                            {u.photo_url ? (
                              <img src={u.photo_url} alt="" className="h-full w-full object-cover" />
                            ) : (
                              <span className="flex h-full w-full items-center justify-center text-[10px] font-bold text-gray-600">{u.username.charAt(0).toUpperCase()}</span>
                            )}
                          </span>
                          <span className="truncate font-bold hover:underline">{isAdmin ? `${u.first_name} ${u.last_name}` : <Handle name={u.username} />}</span>
                        </button>
                        {u.friendshipStatus === "accepted" ? (
                          <span className="shrink-0 text-[10px] font-bold uppercase text-money">Friends</span>
                        ) : u.friendshipStatus === "pending" ? (
                          <span className="shrink-0 text-[10px] font-bold uppercase text-gray-400">Pending</span>
                        ) : (
                          <AddFriendCircle
                            disabled={actionLoadingId === u.username}
                            label={`Add ${atName(u.username)} as a friend`}
                            onClick={() => setConfirmModal({ isOpen: true, type: "add", relationId: null, targetName: u.username })}
                          />
                        )}
                      </div>
                    ))
                  )}
                  {searchMatches.length > SEARCH_RESULT_LIMIT && (
                    <p className="px-3 py-2 text-center text-[10px] text-gray-400">{MORE_MATCHES_HINT}</p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {loading ? (
          <p className="text-xs text-gray-500 text-center py-12">Loading members...</p>
        ) : visibleMembers.length === 0 ? (
          <div className="bg-gray-50 p-10 rounded-xl text-center space-y-2 border border-gray-200">
            <p className="text-xs font-bold text-gray-500 uppercase">No available members found.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {visibleMembers.map((m) => {
              const isAcceptedFriend = m.friendshipStatus === "accepted";
              const isPending = m.friendshipStatus === "pending";
              const isSender = isPending && m.friendshipSender?.toLowerCase() === currentUsername.toLowerCase();
              const isReceiver = isPending && !isSender;
              
              // Safe check prevents null === null evaluation
              const isProcessing = Boolean(actionLoadingId) && (actionLoadingId === m.friendshipId || actionLoadingId === m.username);
              const isDeleting = Boolean(deleteLoadingUserId) && deleteLoadingUserId === m.user_id;
              const isFemaleMember = m.gender?.toLowerCase() === "female";

              return (
                <div key={m.id} className="bg-gray-50 border border-gray-200 p-4 rounded-xl flex items-center justify-between shadow-xs relative">
                  {isAdmin && (
                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={() => setConfirmModal({
                        isOpen: true,
                        type: "delete_user",
                        relationId: null,
                        targetName: m.username,
                        targetUserId: m.user_id,
                      })}
                      className="absolute top-2 right-2 w-5 h-5 bg-scarlet hover:bg-scarlet-dark text-white rounded-sm text-[10px] font-black flex items-center justify-center transition cursor-pointer shadow-xs disabled:opacity-50"
                      title="Delete user entirely"
                    >
                      {isDeleting ? "..." : <TrashMenuIcon className="h-3 w-3" />}
                    </button>
                  )}

                  <div className="flex items-center gap-3">
                    <div 
                      onClick={() => openPhoto(m, m.username)}
                      style={gemBorderStyle(m?.balance_cents)}
                      className="w-14 h-14 cursor-pointer rounded-lg bg-gray-200 overflow-hidden shrink-0 border-[3px] transition hover:opacity-80"
                      title={isAdmin ? "View complete signup info" : "View profile"}
                    >
                      {m.photo_url ? (
                        <img src={m.photo_url} alt="" className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[10px] text-gray-400 font-bold">Img</div>
                      )}
                    </div>

                    <div>
                      <div className="flex items-center gap-2">
                        <h3
                          onClick={() => router.push(`/user/${m.username}`)}
                          className={`text-xs font-black uppercase cursor-pointer hover:underline inline-block px-2 py-0.5 rounded shadow-2xs ${
                            isFemaleMember ? "bg-pink-200 text-gray-900" : "bg-blue-200 text-gray-900"
                          }`}
                        >
                          {isAdmin ? `${m.first_name} ${m.last_name}` : <Handle name={m.username} />}
                        </h3>
                      </div>
                      <button type="button" onClick={() => openPayDialog(m.username)} className="text-[10px] font-mono text-gray-600 font-bold mt-1 cursor-pointer hover:underline"><Handle name={m.username} /></button>
                      <p className="text-[10px] text-gray-500 mt-0.5">Age: {calculateAge(m.dob)} · {m.city || "City not set"}{isOnline(cards[m.username.toLowerCase()]?.lastSeen) ? " · Online" : ""}</p>
                    </div>
                  </div>

                  {isAcceptedFriend ? (
                    <div className="flex flex-col items-end gap-1">
                      <span className="px-2 py-0.5 bg-money-100 text-money-800 text-[9px] font-black uppercase rounded-full">
                        Friend
                      </span>
                      <button
                        disabled={isProcessing}
                        onClick={() => handleRemoveMember(m.friendshipId, m.username)}
                        className="px-2.5 py-0.5 bg-scarlet hover:bg-scarlet-dark text-white rounded text-[9px] font-black uppercase tracking-wider transition cursor-pointer shadow-xs disabled:opacity-50"
                        title="Remove from friends"
                      >
                        {isProcessing ? "..." : "Remove"}
                      </button>
                    </div>
                  ) : isSender ? (
                    <div className="flex flex-col items-end gap-1">
                      <span className="px-2 py-0.5 bg-amber-100 text-amber-800 text-[9px] font-black uppercase rounded-full">
                        Requested
                      </span>
                      <button
                        disabled={isProcessing}
                        onClick={() => setConfirmModal({
                          isOpen: true,
                          type: "cancel",
                          relationId: m.friendshipId,
                          targetName: m.username,
                        })}
                        className="px-2.5 py-0.5 bg-gray-200 hover:bg-scarlet hover:text-white text-gray-700 rounded text-[9px] font-black uppercase tracking-wider transition cursor-pointer shadow-xs disabled:opacity-50"
                        title="Cancel sent friend request"
                      >
                        {isProcessing ? "..." : "Cancel"}
                      </button>
                    </div>
                  ) : isReceiver ? (
                    <div className="flex flex-col items-end gap-1">
                      <span className="px-2 py-0.5 bg-scarlet-100 text-scarlet-dark text-[9px] font-black uppercase rounded-full">
                        Pending
                      </span>
                      <div className="flex gap-1">
                        <button
                          disabled={isProcessing || !isApproved}
                          onClick={() => handleAcceptRequest(m.friendshipId)}
                          className="px-2 py-0.5 bg-money hover:bg-money-dark text-white rounded text-xs font-bold transition cursor-pointer shadow-xs disabled:opacity-50"
                          title="Accept request"
                        >
                          ✓
                        </button>
                        <button
                          disabled={isProcessing}
                          onClick={() => setConfirmModal({
                            isOpen: true,
                            type: "reject",
                            relationId: m.friendshipId,
                            targetName: m.username,
                          })}
                          className="px-2 py-0.5 bg-scarlet hover:bg-scarlet-dark text-white rounded text-xs font-bold transition cursor-pointer shadow-xs disabled:opacity-50"
                          title="Reject request"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  ) : isApproved ? (
                    <AddFriendCircle
                      disabled={isProcessing}
                      label={`Add ${atName(m.username)} as a friend`}
                      onClick={() => setConfirmModal({ isOpen: true, type: "add", relationId: null, targetName: m.username })}
                    />
                  ) : (
                    <AddFriendCircle disabled label="Add as a friend" />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* UNIFIED ADMIN SIGNUP INFO MODAL */}
      {adminModalProfile && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-[200]">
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
              </div>

              <div className="text-xs text-gray-700 pt-2 border-t border-gray-100">
                <span className="font-bold text-gray-400 uppercase text-[10px] block">Residential Address:</span>
                <span className="font-medium text-gray-900">{adminModalProfile.address}</span>
              </div>

              <div className="flex justify-between items-center pt-3 border-t border-gray-100 gap-2">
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
                  className="w-1/2 py-2 rounded text-xs font-bold bg-scarlet hover:bg-scarlet-dark text-white shadow transition cursor-pointer"
                >
                  DELETE USER
                </button>
                <button
                  type="button"
                  onClick={() => setAdminModalProfile(null)}
                  className="w-1/2 py-2 rounded text-xs font-bold bg-brand hover:bg-brand-hover text-gray-900 shadow transition cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* UNIFIED DESTRUCTIVE CONFIRMATION MODAL */}
      {confirmModal.isOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-[250]">
          <div className="bg-white rounded-xl shadow-2xl border border-gray-200 w-full max-w-sm overflow-hidden text-left">
            <div className="bg-[#000000] text-white p-4 flex justify-between items-center font-bold">
              <h3 className="text-base font-bold text-white">
                {confirmModal.type === "add" ? "Add Friend" : confirmModal.type === "reject" ? "Reject Friend Request" : confirmModal.type === "remove" ? "Remove Friend" : confirmModal.type === "cancel" ? "Cancel Friend Request" : "Delete User Confirmation"}
              </h3>
              <button
                type="button"
                onClick={() => setConfirmModal({ isOpen: false, type: null, relationId: null, targetName: null, targetUserId: null })}
                className="text-gray-400 hover:text-white text-lg leading-none cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="h-1 bg-brand" />

            <div className="p-5 space-y-4">
              <p className="text-xs text-gray-700 font-medium leading-relaxed">
                {confirmModal.type === "add" ? (
                  <>Add <Handle name={confirmModal.targetName || ""} /> as a friend?</>
                ) : confirmModal.type === "reject" ? (
                  <>Are you sure you want to reject @<strong>{confirmModal.targetName}</strong>&apos;s friend request?</>
                ) : confirmModal.type === "remove" ? (
                  <>Are you sure you want to remove @<strong>{confirmModal.targetName}</strong> from your friends list?</>
                ) : confirmModal.type === "cancel" ? (
                  <>Are you sure you want to cancel your friend request to @<strong>{confirmModal.targetName}</strong>?</>
                ) : (
                  <>Are you sure you want to completely delete @<strong>{confirmModal.targetName}</strong>? This cannot be undone.</>
                )}
              </p>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setConfirmModal({ isOpen: false, type: null, relationId: null, targetName: null, targetUserId: null })}
                  className="w-1/2 py-2 rounded text-xs font-semibold border border-gray-300 hover:bg-gray-100 transition cursor-pointer text-gray-700"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (confirmModal.type === "add" && confirmModal.targetName) {
                      const name = confirmModal.targetName;
                      setConfirmModal({ isOpen: false, type: null, relationId: null, targetName: null, targetUserId: null });
                      void handleAddMember(name);
                      return;
                    }
                    if (confirmModal.type === "delete_user") {
                      void executeDeleteUserFull();
                      return;
                    }
                    void executeConfirmedAction();
                  }}
                  className={`w-1/2 py-2 rounded text-xs font-bold shadow transition cursor-pointer ${confirmModal.type === "add" ? "bg-brand text-gray-900 hover:bg-brand-hover" : "bg-scarlet hover:bg-scarlet-dark text-white"}`}
                >
                  {confirmModal.type === "add" ? "Add" : "Confirm"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}