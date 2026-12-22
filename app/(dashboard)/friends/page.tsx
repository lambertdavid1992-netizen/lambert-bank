"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import Handle, { atName } from "@/components/AdminBadge";
import {
  MORE_MATCHES_HINT,
  SEARCHING_TEXT,
  SEARCH_RESULT_LIMIT,
  cleanUserSearchInput,
  moveHighlight,
  scrollHighlightIntoView,
  userSearchFilter,
  userSearchMissingText,
} from "@/lib/search";
import { createBrowserClient } from "@supabase/ssr";
import { useRouter } from "next/navigation";
import { loadCard, pushAlert, saveCard, withPrivateInfo } from "@/lib/socialUpgrade";
import { openPayDialog } from "@/components/PaySomeone";
import { gemBorderStyle } from "@/components/ProfileRanks";
import { openSiteNotice } from "@/components/SiteNotice";
import { readSession } from "@/lib/authSession";
import FastField from "@/components/FastField";
import { TrashMenuIcon } from "@/components/ActionMenu";

interface FriendRelation {
  id: string;
  sender_username: string;
  receiver_username: string;
  status: "pending" | "accepted";
  profile?: any;
}

function AddFriendCircle({ disabled, label, onClick }: { disabled?: boolean; label: string; onClick?: () => void }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full bg-money text-white shadow-xs transition hover:bg-money-dark disabled:cursor-not-allowed disabled:opacity-50 sm:h-7 sm:w-7"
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

export default function FriendsPage() {
  const router = useRouter();
  const supabase = createBrowserClient(
    "https://bucijzexpxsuxvsnwwyu.supabase.co",
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ1Y2lqemV4cHhzdXh2c253d3l1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODg5MzM2NjAsImV4cCI6MjEwNDUwOTY2MH0.Gr34yXf6UDlZq54nEKZAvaUCnfXla26LoVSH3YY5u1M"
  );

  const [currentUsername, setCurrentUsername] = useState<string>("");
  const [favourites, setFavourites] = useState<string[]>([]);
  const [isApproved, setIsApproved] = useState<boolean>(true);
  const [friends, setFriends] = useState<FriendRelation[]>([]);
  const [friendRequests, setFriendRequests] = useState<FriendRelation[]>([]);
  const [sentRequests, setSentRequests] = useState<FriendRelation[]>([]);
  const [activeTab, setActiveTab] = useState<"FRIENDS" | "REQUESTS" | "SENT">("FRIENDS");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const latestFriendSearch = useRef("");
  const [searchHasMore, setSearchHasMore] = useState(false);
  const [searchActive, setSearchActive] = useState(0);
  const [friendSearching, setFriendSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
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

  const isAdmin = currentUsername.toLowerCase() === "kingdavid";
  const openPhoto = (person: any, username: string) => {
    if (!username) return;
    if (isAdmin) withPrivateInfo(supabase, person).then(setAdminModalProfile);
    else router.push(`/user/${username}`);
  };

  const calculateAge = (dobString: string) => {
    if (!dobString) return "N/A";
    const dob = new Date(dobString);
    if (isNaN(dob.getTime())) return dobString;
    const diff = Date.now() - dob.getTime();
    const ageDate = new Date(diff);
    return Math.abs(ageDate.getUTCFullYear() - 1970);
  };

  const loadData = useCallback(async (isInitial = false) => {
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
    const card = await loadCard(supabase, myUsername);
    setFavourites(card.favourites || []);
    setIsApproved(true);

    const { data: relations } = await supabase
      .from("friendships")
      .select("*")
      .or(`sender_username.eq.${myUsername},receiver_username.eq.${myUsername}`);

    if (relations) {
      const acceptedList: FriendRelation[] = [];
      const pendingIncomingList: FriendRelation[] = [];
      const pendingSentList: FriendRelation[] = [];

      for (const rel of relations) {
        const otherUsername = rel.sender_username.toLowerCase() === myUsername.toLowerCase() 
          ? rel.receiver_username 
          : rel.sender_username;

        const { data: targetProfile } = await supabase
          .from("profiles")
          .select("*")
          .eq("username", otherUsername)
          .single();

        const enrichedRel = { ...rel, profile: targetProfile };

        if (rel.status === "accepted") {
          acceptedList.push(enrichedRel);
        } else if (rel.status === "pending") {
          if (rel.receiver_username.toLowerCase() === myUsername.toLowerCase()) {
            pendingIncomingList.push(enrichedRel);
          } else if (rel.sender_username.toLowerCase() === myUsername.toLowerCase()) {
            pendingSentList.push(enrichedRel);
          }
        }
      }

      setFriends(acceptedList);
      setFriendRequests(pendingIncomingList);
      setSentRequests(pendingSentList);
    }

    if (isInitial) setLoading(false);
  }, [router, supabase]);

  useEffect(() => {
    loadData(true);
  }, [loadData]);

  // Realtime subscription replacing 3-second polling
  useEffect(() => {
    const channel = supabase
      .channel("friends-realtime-sync")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "friendships" },
        () => {
          loadData(false);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, loadData]);

  const handleSearchUsers = async (typed: string) => {
    const query = cleanUserSearchInput(typed);
    setSearchQuery(query);
    latestFriendSearch.current = query;
    const filter = userSearchFilter(query);
    if (!filter) {
      setSearchResults([]);
      setSearchHasMore(false);
      setFriendSearching(false);
      return;
    }

    setFriendSearching(true);
    const { data } = await supabase
      .from("profiles")
      .select("*")
      .or(filter)
      .neq("username", currentUsername)
      .order("username")
      .limit(SEARCH_RESULT_LIMIT + 1);

    if (userSearchFilter(latestFriendSearch.current) !== filter) return;
    const found = data || [];
    setSearchResults(found.slice(0, SEARCH_RESULT_LIMIT));
    setSearchHasMore(found.length > SEARCH_RESULT_LIMIT);
    setSearchActive(0);
    setFriendSearching(false);
  };

  const handleSendRequest = async (targetUsername: string) => {
    const { error } = await supabase.from("friendships").insert({
      sender_username: currentUsername,
      receiver_username: targetUsername,
      status: "pending",
    });

    if (error) {
      openSiteNotice("Friend request", "Failed to send request: " + error.message);
    } else {
      pushAlert(supabase, targetUsername, `${atName(currentUsername)} sent a friend request`, currentUsername);
      setSearchQuery("");
      setSearchResults([]);
      await loadData(false);
    }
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
      await loadData(false);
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
      await loadData(false);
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
      await loadData(false);
    }
    setActionLoadingId(null);
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-lg border border-gray-200 shadow-sm overflow-hidden p-6 space-y-6">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center border-b border-gray-100 pb-4 gap-4">
          <div>
            <h2 className="text-base font-bold text-gray-900 uppercase">Friends Network</h2>
            <p className="text-xs text-gray-500">Connect with other members and manage your social network.</p>
          </div>

          {isApproved ? (
            <div className="relative w-full sm:w-72">
              <FastField
                key="active-search-input"
                type="text"
                value={searchQuery}
                clean={cleanUserSearchInput}
                onValue={handleSearchUsers}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    handleSearchUsers("");
                    return;
                  }
                  const next = moveHighlight(e.key, searchActive, searchResults.length);
                  if (next !== null) {
                    e.preventDefault();
                    setSearchActive(next);
                    scrollHighlightIntoView("friends", next);
                  } else if (e.key === "Enter" && searchResults[searchActive]) {
                    e.preventDefault();
                    router.push(`/user/${searchResults[searchActive].username}`);
                  }
                }}
                placeholder="Search users to add..."
                className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:outline-none focus:border-brand font-medium bg-gray-50/50"
              />
              {userSearchFilter(searchQuery) !== "" && (
                <div data-search-list="friends" className="absolute left-0 right-0 mt-1 bg-white border border-gray-200 rounded-lg shadow-xl z-20 max-h-64 overflow-y-auto">
                  {friendSearching && searchResults.length === 0 && (
                    <p className="px-3 py-2.5 text-xs text-gray-400">{SEARCHING_TEXT}</p>
                  )}
                  {!friendSearching && searchResults.length === 0 && (
                    <p className="px-3 py-2.5 text-xs text-gray-500">{userSearchMissingText(searchQuery)}</p>
                  )}
                  {searchResults.map((u, index) => (
                    <div
                      key={u.id}
                      data-search-index={index}
                      onMouseEnter={() => setSearchActive(index)}
                      className={`flex items-center justify-between px-3 py-2 text-xs ${index === searchActive ? "bg-amber-50" : "hover:bg-gray-50"}`}
                    >
                      <div>
                        <button type="button" onClick={() => router.push(`/user/${u.username}`)} className="font-bold block cursor-pointer hover:underline text-left">{isAdmin ? `${u.first_name} ${u.last_name}` : <Handle name={u.username} />}</button>
                        <button type="button" onClick={() => openPayDialog(u.username)} className="text-gray-400 font-mono text-[10px] cursor-pointer hover:underline"><Handle name={u.username} /></button>
                      </div>
                      <AddFriendCircle
                        label={`Add ${atName(u.username)} as a friend`}
                        onClick={() => setConfirmModal({ isOpen: true, type: "add", relationId: null, targetName: u.username })}
                      />
                    </div>
                  ))}
                  {!friendSearching && searchHasMore && <p className="px-3 py-2 text-center text-[10px] text-gray-400">{MORE_MATCHES_HINT}</p>}
                </div>
              )}
            </div>
          ) : (
            <div className="w-full sm:w-72">
              <input
                key="locked-search-input"
                type="text"
                disabled
                value=""
                placeholder="Search locked: Pending approval..."
                className="w-full px-3 py-2 text-xs border border-gray-200 rounded-lg bg-gray-100 text-gray-400 cursor-not-allowed font-medium"
              />
            </div>
          )}
        </div>

        <div className="flex border-b border-gray-200 gap-6 overflow-x-auto">
          <button
            onClick={() => setActiveTab("FRIENDS")}
            className={`pb-3 text-xs font-bold uppercase tracking-wider border-b-2 transition cursor-pointer flex items-center gap-2 shrink-0 ${
              activeTab === "FRIENDS" ? "border-brand text-gray-900" : "border-transparent text-gray-500 hover:text-gray-800"
            }`}
          >
            <span>Friends</span>
            <span className="bg-slate-100 text-slate-700 px-1.5 py-0.2 rounded-full text-[10px]">{friends.length}</span>
          </button>
          
          <button
            onClick={() => setActiveTab("REQUESTS")}
            className={`pb-3 text-xs font-bold uppercase tracking-wider border-b-2 transition cursor-pointer flex items-center gap-2 shrink-0 ${
              activeTab === "REQUESTS" ? "border-brand text-gray-900" : "border-transparent text-gray-500 hover:text-gray-800"
            }`}
          >
            <span>REQUESTS</span>
            {friendRequests.length > 0 && (
              <span className="w-5 h-5 bg-scarlet text-white rounded-full text-[10px] font-bold flex items-center justify-center shadow-xs">
                {friendRequests.length}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab("SENT")}
            className={`pb-3 text-xs font-bold uppercase tracking-wider border-b-2 transition cursor-pointer flex items-center gap-2 shrink-0 ${
              activeTab === "SENT" ? "border-brand text-gray-900" : "border-transparent text-gray-500 hover:text-gray-800"
            }`}
          >
            <span>PENDING</span>
            {sentRequests.length > 0 && (
              <span className="w-5 h-5 bg-brand text-gray-900 rounded-full text-[10px] font-bold flex items-center justify-center shadow-xs">
                {sentRequests.length}
              </span>
            )}
          </button>
        </div>

        {loading ? (
          <p className="text-xs text-gray-500 text-center py-12">Loading network...</p>
        ) : activeTab === "FRIENDS" ? (
          friends.length === 0 ? (
            <div className="bg-gray-50 p-10 rounded-xl text-center space-y-2 border border-gray-200">
              <p className="text-xs font-bold text-gray-500 uppercase">You have no friends added yet.</p>
              <p className="text-[11px] text-gray-400">Use the search bar above or check the Members page to add friends.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[...friends].sort((a, b) => {
                const nameOf = (item: FriendRelation) => item.sender_username.toLowerCase() === currentUsername.toLowerCase() ? item.receiver_username : item.sender_username;
                const labelOf = (item: FriendRelation) => {
                  const username = nameOf(item);
                  if (!isAdmin) return username;
                  const legal = `${item.profile?.first_name || ""} ${item.profile?.last_name || ""}`.trim();
                  return legal || username;
                };
                const fav = (name: string) => favourites.some((entry) => entry.toLowerCase() === name.toLowerCase());
                const byFavourite = Number(fav(nameOf(b))) - Number(fav(nameOf(a)));
                if (byFavourite !== 0) return byFavourite;
                return labelOf(a).localeCompare(labelOf(b), undefined, { sensitivity: "base" });
              }).map((item) => {
                const friendProf = item.profile;
                const friendUsername = item.sender_username.toLowerCase() === currentUsername.toLowerCase() 
                  ? item.receiver_username 
                  : item.sender_username;
                const isProcessing = Boolean(actionLoadingId) && actionLoadingId === item.id;
                const isDeleting = Boolean(deleteLoadingUserId) && deleteLoadingUserId === friendProf?.user_id;
                const isFemaleFriend = friendProf?.gender?.toLowerCase() === "female";

                return (
                  <div key={item.id} className="relative bg-gray-50 border border-gray-200 p-4 rounded-xl flex items-center justify-between shadow-xs">
                    {isAdmin && friendUsername.toLowerCase() !== "kingdavid" && (
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => setConfirmModal({
                          isOpen: true,
                          type: "delete_user",
                          relationId: null,
                          targetName: friendUsername,
                          targetUserId: friendProf?.user_id,
                        })}
                        className="absolute top-2 right-2 w-5 h-5 bg-scarlet hover:bg-scarlet-dark text-white rounded-sm text-[10px] font-black flex items-center justify-center transition cursor-pointer shadow-xs disabled:opacity-50"
                        title="Delete user entirely"
                      >
                        {isDeleting ? "..." : <TrashMenuIcon className="h-3 w-3" />}
                      </button>
                    )}
                    <div className="flex items-center gap-3">
                      <div 
                        onClick={() => openPhoto(friendProf, friendUsername)}
                        style={gemBorderStyle(friendProf?.balance_cents)}
                        className="w-14 h-14 cursor-pointer rounded-lg bg-gray-200 overflow-hidden shrink-0 border-[3px] transition hover:opacity-80"
                        title={isAdmin ? "View complete signup info" : "View profile"}
                      >
                        {friendProf?.photo_url ? (
                          <img src={friendProf.photo_url} alt="" className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-[10px] text-gray-400 font-bold">Img</div>
                        )}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            title={favourites.some((entry) => entry.toLowerCase() === friendUsername.toLowerCase()) ? "Unstar favourite" : "Star as favourite"}
                            onClick={async () => {
                              const card = await loadCard(supabase, currentUsername);
                              const starred = card.favourites.some((entry) => entry.toLowerCase() === friendUsername.toLowerCase());
                              const next = starred
                                ? card.favourites.filter((entry) => entry.toLowerCase() !== friendUsername.toLowerCase())
                                : [...card.favourites, friendUsername];
                              const error = await saveCard(supabase, currentUsername, { ...card, favourites: next });
                              if (error) openSiteNotice("Something went wrong", error);
                              else setFavourites(next);
                            }}
                            className={`text-sm leading-none cursor-pointer ${favourites.some((entry) => entry.toLowerCase() === friendUsername.toLowerCase()) ? "text-brand" : "text-gray-300"}`}
                          >
                            ★
                          </button>
                          <h3
                            onClick={() => router.push(`/user/${friendUsername}`)}
                            className={`text-xs font-black uppercase cursor-pointer hover:underline inline-block px-2 py-0.5 rounded shadow-2xs ${
                              isFemaleFriend ? "bg-pink-200 text-gray-900" : "bg-blue-200 text-gray-900"
                            }`}
                          >
                            {isAdmin ? `${friendProf?.first_name || ""} ${friendProf?.last_name || ""}`.trim() : <Handle name={friendUsername} />}
                          </h3>
                        </div>
                        <button type="button" onClick={() => openPayDialog(friendUsername)} className="text-[10px] font-mono text-gray-600 font-bold mt-1 cursor-pointer hover:underline"><Handle name={friendUsername} /></button>
                        <p className="text-[10px] text-gray-500 mt-0.5">Age: {calculateAge(friendProf?.dob)}</p>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1">
                      <span className="px-2 py-0.5 bg-money-100 text-money-800 text-[9px] font-black uppercase rounded-full">
                        Friend
                      </span>
                      <button
                        disabled={isProcessing}
                        onClick={() => handleRemoveMember(item.id, friendUsername)}
                        className="px-2.5 py-0.5 bg-scarlet hover:bg-scarlet-dark text-white rounded text-[9px] font-black uppercase tracking-wider transition cursor-pointer shadow-xs disabled:opacity-50"
                        title="Remove from friends"
                      >
                        {isProcessing ? "..." : "Remove"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : activeTab === "REQUESTS" ? (
          friendRequests.length === 0 ? (
            <div className="bg-gray-50 p-10 rounded-xl text-center space-y-2 border border-gray-200">
              <p className="text-xs font-bold text-gray-500 uppercase">No incoming requests.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {friendRequests.map((req) => {
                const reqProf = req.profile;
                const isProcessing = Boolean(actionLoadingId) && actionLoadingId === req.id;
                const isFemaleReq = reqProf?.gender?.toLowerCase() === "female";

                return (
                  <div key={req.id} className="bg-gray-50 border border-gray-200 p-4 rounded-xl flex items-center justify-between shadow-xs">
                    <div className="flex items-center gap-3">
                      <div 
                        onClick={() => openPhoto(reqProf, req.sender_username)}
                        style={gemBorderStyle(reqProf?.balance_cents)}
                        className="w-14 h-14 cursor-pointer rounded-lg bg-gray-200 overflow-hidden shrink-0 border-[3px] transition hover:opacity-80"
                        title={isAdmin ? "View complete signup info" : "View profile"}
                      >
                        {reqProf?.photo_url ? (
                          <img src={reqProf.photo_url} alt="" className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-[10px] text-gray-400 font-bold">Img</div>
                        )}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h3
                            onClick={() => router.push(`/user/${req.sender_username}`)}
                            className={`text-xs font-black uppercase cursor-pointer hover:underline inline-block px-2 py-0.5 rounded shadow-2xs ${
                              isFemaleReq ? "bg-pink-200 text-gray-900" : "bg-blue-200 text-gray-900"
                            }`}
                          >
                            {isAdmin ? `${reqProf?.first_name || ""} ${reqProf?.last_name || ""}`.trim() : <Handle name={req.sender_username} />}
                          </h3>
                        </div>
                        <button type="button" onClick={() => openPayDialog(req.sender_username)} className="text-[10px] font-mono text-gray-600 font-bold mt-1 cursor-pointer hover:underline"><Handle name={req.sender_username} /></button>
                        <p className="text-[10px] text-gray-500 mt-0.5">Age: {calculateAge(reqProf?.dob)}</p>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1">
                      <span className="px-2 py-0.5 bg-scarlet-100 text-scarlet-dark text-[9px] font-black uppercase rounded-full">
                        Pending
                      </span>
                      <div className="flex gap-1">
                        <button
                          disabled={isProcessing || !isApproved}
                          onClick={() => handleAcceptRequest(req.id)}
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
                            relationId: req.id,
                            targetName: req.sender_username,
                          })}
                          className="px-2 py-0.5 bg-scarlet hover:bg-scarlet-dark text-white rounded text-xs font-bold transition cursor-pointer shadow-xs disabled:opacity-50"
                          title="Reject request"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : (
          sentRequests.length === 0 ? (
            <div className="bg-gray-50 p-10 rounded-xl text-center space-y-2 border border-gray-200">
              <p className="text-xs font-bold text-gray-500 uppercase">No outgoing requests.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {sentRequests.map((req) => {
                const reqProf = req.profile;
                const isProcessing = Boolean(actionLoadingId) && actionLoadingId === req.id;
                const isFemaleSent = reqProf?.gender?.toLowerCase() === "female";

                return (
                  <div key={req.id} className="bg-gray-50 border border-gray-200 p-4 rounded-xl flex items-center justify-between shadow-xs">
                    <div className="flex items-center gap-3">
                      <div 
                        onClick={() => openPhoto(reqProf, req.receiver_username)}
                        style={gemBorderStyle(reqProf?.balance_cents)}
                        className="w-14 h-14 cursor-pointer rounded-lg bg-gray-200 overflow-hidden shrink-0 border-[3px] transition hover:opacity-80"
                        title={isAdmin ? "View complete signup info" : "View profile"}
                      >
                        {reqProf?.photo_url ? (
                          <img src={reqProf.photo_url} alt="" className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-[10px] text-gray-400 font-bold">Img</div>
                        )}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h3
                            onClick={() => router.push(`/user/${req.receiver_username}`)}
                            className={`text-xs font-black uppercase cursor-pointer hover:underline inline-block px-2 py-0.5 rounded shadow-2xs ${
                              isFemaleSent ? "bg-pink-200 text-gray-900" : "bg-blue-200 text-gray-900"
                            }`}
                          >
                            {isAdmin ? `${reqProf?.first_name || ""} ${reqProf?.last_name || ""}`.trim() : <Handle name={req.receiver_username} />}
                          </h3>
                        </div>
                        <button type="button" onClick={() => openPayDialog(req.receiver_username)} className="text-[10px] font-mono text-gray-600 font-bold mt-1 cursor-pointer hover:underline"><Handle name={req.receiver_username} /></button>
                        <p className="text-[10px] text-gray-500 mt-0.5">Age: {calculateAge(reqProf?.dob)}</p>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1">
                      <span className="px-2 py-0.5 bg-amber-100 text-amber-800 text-[9px] font-black uppercase rounded-full">
                        Requested
                      </span>
                      <button
                        disabled={isProcessing}
                        onClick={() => setConfirmModal({
                          isOpen: true,
                          type: "cancel",
                          relationId: req.id,
                          targetName: req.receiver_username,
                        })}
                        className="px-2.5 py-0.5 bg-gray-200 hover:bg-scarlet hover:text-white text-gray-700 rounded text-[9px] font-black uppercase tracking-wider transition cursor-pointer shadow-xs disabled:opacity-50"
                        title="Cancel sent friend request"
                      >
                        {isProcessing ? "..." : "Cancel"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        )}
      </div>

      {/* UNIFIED ADMIN SIGNUP INFO MODAL */}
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
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl shadow-2xl border border-gray-200 w-full max-w-sm overflow-hidden text-left">
            <div className="bg-[#000000] text-white p-4 flex justify-between items-center font-bold">
              <h3 className="text-base font-bold text-white">
                {confirmModal.type === "add" ? "Add Friend" : confirmModal.type === "reject" ? "Reject Friend Request" : confirmModal.type === "remove" ? "Remove Friend" : confirmModal.type === "cancel" ? "Cancel Friend Request" : "Delete User Entirely"}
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
                  <>Are you sure you want to completely delete @<strong>{confirmModal.targetName}</strong>? This will reset all profile, wall, and account data entirely while preserving transaction records.</>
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
                      void handleSendRequest(name);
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