"use client";

import { useEffect, useLayoutEffect, useState, useCallback, useRef, Suspense, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Handle, { atName, isAdminUsername } from "@/components/AdminBadge";
import { createBrowserClient } from "@supabase/ssr";
import Link from "next/link";
import { useRouter, useParams } from "next/navigation";
import { compressImageFile, mediaStorageRef, MEDIA_BUCKET } from "@/lib/imageUtils";
import ProfileAbout, { ProfileThought, ProfileViews } from "@/components/ProfileAbout";
import { GemMember, gemBorderStyle, ProfileBalance, TimeRankBadge, useFitProfilePhoto } from "@/components/ProfileRanks";
import { membershipSeconds, useSessionTimer } from "@/components/SessionTimerProvider";
import GiftPicker from "@/components/GiftPicker";
import { PetTradeDialog, PetTradeHandIcon } from "@/components/PetTradeDialog";
import { formatCredit, isHiddenThought, loadCard, patchCard, pushAlert, stamp, THREAD_POST_CHAR_LIMIT } from "@/lib/socialUpgrade";
import { clipGraphemes } from "@/lib/composer";
import ThreadWriteBox from "@/components/ThreadWriteBox";
import { addThreadImageToGallery, enqueueGalleryUpload, loadProfileGallery, pinProfilePhoto, snapshotImageFile, uploadGalleryPhoto } from "@/lib/profileGallery";
import GalleryPhotoDialog, { GalleryThumb, ProfileMark, galleryGridClass } from "@/components/GalleryPhotoDialog";
import { ActionMenu, threadCardClickBlocked } from "@/components/ActionMenu";
import { closeOpenActionMenu, pinPageTop } from "@/lib/clickGuard";
import { ProfilePhotoChoice } from "@/components/ProfilePhotoChoice";
import { useForwardTarget } from "@/components/ForwardLink";
import ThreadDialog, { FeedThreadPhoto, ThreadCardText } from "@/components/ThreadDialog";
import { sameReaction, withReaction } from "@/lib/reactions";
import { loadAccountProfile, retireReplacedAvatar, saveProfilePhoto } from "@/lib/profilePhoto";
import { openPayDialog } from "@/components/PaySomeone";
import { PersonName } from "@/components/PersonName";
import { openCreditNotice } from "@/components/SiteNotice";
import { Emoji } from "@/components/Emoji";
import { openSiteNotice } from "@/components/SiteNotice";
import { FitReplyTally, MessagesIcon, MiniMessenger, QuietReply, ReplyList, StampReactions, repliesWithDonors } from "@/components/ReplyChat";
import { aimDebit, commentDeletePrompt, debitSeen, donationRefundPrompt, donationTargetId, refundDonation, removePhotoComment, removeReply, sendReply, setOneReaction, showDebit, toggleDonationReaction, type PostDonor } from "@/lib/replyCharge";
import { RefundGlyph } from "@/components/ChatLedgerIcon";
import { countComments, findInComments, mapCommentTree } from "@/lib/commentTree";
import { fetchThreadRows, hydrateThreads, threadCursor, type ThreadCursor } from "@/lib/profileThreads";
import { readSession } from "@/lib/authSession";
import { playMoneySound } from "@/lib/moneySounds";

interface LikeRecord {
  username: string;
  reaction_type: string;
}

interface CommentLikeRecord {
  comment_id: string;
  username: string;
  reaction_type: string;
}

interface CommentRecord {
  id: string;
  post_id: string;
  username: string;
  content: string;
  created_at: string;
  likes: CommentLikeRecord[];
  userReaction: string | null;
  replies?: CommentRecord[];
}

interface Post {
  id: string;
  username: string;
  profile_username: string;
  content: string;
  image_url: string | null;
  created_at: string;
  likes: LikeRecord[];
  userReaction: string | null;
  comments: CommentRecord[];
  donors?: PostDonor[];
  earned?: number;
}

interface GalleryLikeRecord {
  gallery_id: string;
  username: string;
  reaction_type: string;
}

interface PhotoComment {
  id: string;
  username: string;
  content: string;
  created_at: string;
  likes: LikeRecord[];
  userReaction: string | null;
}

interface GalleryItem {
  id: string;
  profile_username: string;
  image_url: string;
  created_at: string;
  username: string;
  source_post_id?: string | null;
  likes: GalleryLikeRecord[];
  userReaction: string | null;
  comments: PhotoComment[];
  donors?: PostDonor[];
  earned?: number;
}

interface ConfirmModalState {
  isOpen: boolean;
  title: string;
  message: string;
  refund?: boolean;
  positive?: boolean;
  confirmLabel?: string;
  onConfirm: () => Promise<void> | void;
}

function CircleMark({ children, className, title, label, disabled, onClick }: { children: ReactNode; className: string; title: string; label: string; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full shadow-xs transition disabled:cursor-not-allowed disabled:opacity-50 sm:h-7 sm:w-7 ${className}`}
    >
      {children}
    </button>
  );
}

function PlusMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 sm:h-4 sm:w-4" fill="none" stroke="currentColor" strokeWidth="2.75" strokeLinecap="round" aria-hidden="true">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

function ProfileFriendButton({
  busy,
  status,
  sentByMe,
  name,
  onAdd,
  onAccept,
  onCancel,
  onReject,
  onRemove,
}: {
  busy: boolean;
  status: string | null;
  sentByMe: boolean;
  name: string;
  onAdd: () => void;
  onAccept: () => void;
  onCancel: () => void;
  onReject: () => void;
  onRemove: () => void;
}) {
  const who = atName(name);
  if (status === "accepted") {
    return (
      <CircleMark className="cursor-pointer bg-money text-white hover:bg-money-dark" title={`Friends with ${who}. Remove`} label={`Remove ${who} from friends`} disabled={busy} onClick={onRemove}>
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 sm:h-4 sm:w-4" fill="none" stroke="currentColor" strokeWidth="2.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M5 12.5 9.2 17 19 7" />
        </svg>
      </CircleMark>
    );
  }
  if (status === "pending" && sentByMe) {
    return (
      <CircleMark className="cursor-pointer bg-gray-200 text-gray-700 hover:bg-scarlet hover:text-white" title={`Cancel friend request to ${who}`} label={`Cancel friend request to ${who}`} disabled={busy} onClick={onCancel}>
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 sm:h-4 sm:w-4" fill="none" stroke="currentColor" strokeWidth="2.75" strokeLinecap="round" aria-hidden="true">
          <path d="M6 6l12 12M18 6 6 18" />
        </svg>
      </CircleMark>
    );
  }
  if (status === "pending") {
    return (
      <>
        <CircleMark className="cursor-pointer bg-money text-white hover:bg-money-dark" title={`Accept friend request from ${who}`} label={`Accept friend request from ${who}`} disabled={busy} onClick={onAccept}>
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 sm:h-4 sm:w-4" fill="none" stroke="currentColor" strokeWidth="2.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M5 12.5 9.2 17 19 7" />
          </svg>
        </CircleMark>
        <CircleMark className="cursor-pointer bg-scarlet text-white hover:bg-scarlet-dark" title={`Reject friend request from ${who}`} label={`Reject friend request from ${who}`} disabled={busy} onClick={onReject}>
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 sm:h-4 sm:w-4" fill="none" stroke="currentColor" strokeWidth="2.75" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </CircleMark>
      </>
    );
  }
  return (
    <CircleMark className="cursor-pointer bg-money text-white hover:bg-money-dark" title={`Add ${who} as a friend`} label={`Add ${who} as a friend`} disabled={busy} onClick={onAdd}>
      {busy ? <span className="text-[10px] font-black leading-none">…</span> : <PlusMark />}
    </CircleMark>
  );
}

function UserProfileContent() {
  const router = useRouter();
  const routeParams = useParams();
  const rawUsername = routeParams?.username as string | undefined;
  const targetUsernameFromRoute = rawUsername ? decodeURIComponent(rawUsername) : null;
  useLayoutEffect(() => {
    pinPageTop();
  }, [targetUsernameFromRoute]);

  const supabase = createBrowserClient(
    "https://bucijzexpxsuxvsnwwyu.supabase.co",
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ1Y2lqemV4cHhzdXh2c253d3l1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODg5MzM2NjAsImV4cCI6MjEwNDUwOTY2MH0.Gr34yXf6UDlZq54nEKZAvaUCnfXla26LoVSH3YY5u1M"
  );

  const [profile, setProfile] = useState<any>(null);
  const giftLockRef = useRef(false);
  const giftButtonRef = useRef<HTMLButtonElement>(null);
  const [giftDebits, setGiftDebits] = useState<{ id: number; cents: number; left: number; top: number }[]>([]);
  const showGiftDebit = (cents: number) => {
    playMoneySound(cents, "debit");
    const rect = giftButtonRef.current?.getBoundingClientRect();
    if (!rect) return;
    const id = Date.now() + Math.random();
    setGiftDebits((prev) => [...prev, { id, cents, left: rect.left + rect.width / 2, top: rect.top - 8 }]);
    window.setTimeout(() => setGiftDebits((prev) => prev.filter((float) => float.id !== id)), 1900);
  };
  const [currentUserProfile, setCurrentUserProfile] = useState<any>(null);
  const [currentUsername, setCurrentUsername] = useState<string>("");
  const [friendship, setFriendship] = useState<{ id: string; status: string; sender: string } | null>(null);
  const [friendBusy, setFriendBusy] = useState(false);
  const [showGifts, setShowGifts] = useState(false);
  const [showPets, setShowPets] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [reportReason, setReportReason] = useState("");
  const [reportSent, setReportSent] = useState(false);
  const [blockedByThem, setBlockedByThem] = useState(false);
  const [iBlockedThem, setIBlockedThem] = useState(false);
  const blockRead = useRef(0);
  const [loading, setLoading] = useState(true);

  // Timeline wall state
  const [posts, setPosts] = useState<Post[]>([]);
  const [hasOlderThreads, setHasOlderThreads] = useState(false);
  const [loadingOlderThreads, setLoadingOlderThreads] = useState(false);
  const postsRef = useRef<Post[]>([]);
  const threadCursorRef = useRef<ThreadCursor | null>(null);
  const hasOlderRef = useRef(false);
  const wallGen = useRef(0);
  const [posting, setPosting] = useState<boolean>(false);

  // Gallery state
  const [galleryImages, setGalleryImages] = useState<GalleryItem[]>([]);
  const [uploadingImage, setUploadingImage] = useState<boolean>(false);
  const [uploadingAvatar, setUploadingAvatar] = useState<boolean>(false);
  const [photoChoiceOpen, setPhotoChoiceOpen] = useState(false);
  const [selectedGalleryImage, setSelectedGalleryImage] = useState<GalleryItem | null>(null);
  const [expandedGalleryComments, setExpandedGalleryComments] = useState<{ [galleryId: string]: boolean }>({});
  const [selectedThread, setSelectedThread] = useState<Post | null>(null);
  const [threadAtFirstComment, setThreadAtFirstComment] = useState(false);
  const [replyingPost, setReplyingPost] = useState<string | null>(null);
  const [profileMessage, setProfileMessage] = useState(false);
  const [focusCommentId, setFocusCommentId] = useState<string | undefined>(undefined);
  const openThread = (post: Post, atFirstComment: boolean, commentId?: string) => {
    if (threadCardClickBlocked()) return;
    closeOpenActionMenu();
    setThreadAtFirstComment(atFirstComment);
    setFocusCommentId(commentId);
    setSelectedThread(post);
  };
  useForwardTarget(Boolean(!loading && profile), (id, commentId) => {
    const post = posts.find((item) => item.id === id);
    if (post) openThread(post, false, commentId);
    else openSiteNotice("Thread unavailable", "That thread is no longer on this profile.");
  }, (id, commentId) => {
    const photo = galleryImages.find((item) => item.id === id);
    if (photo) {
      setFocusCommentId(commentId);
      setSelectedGalleryImage(photo);
    } else openSiteNotice("Photo unavailable", "That photo is no longer in this gallery.");
  });

  // Pending Warning Modal State
  const [warningModalOpen, setWarningModalOpen] = useState(false);
  const [warningMessage, setWarningMessage] = useState("");

  // Custom Confirmation Modal State
  const [confirmModal, setConfirmModal] = useState<ConfirmModalState>({
    isOpen: false,
    title: "",
    message: "",
    onConfirm: () => {},
  });

  const calculateAge = (dobString: string) => {
    if (!dobString) return "N/A";
    const dob = new Date(dobString);
    if (isNaN(dob.getTime())) return dobString;
    const diff = Date.now() - dob.getTime();
    const ageDate = new Date(diff);
    const years = Math.abs(ageDate.getUTCFullYear() - 1970);
    return `${years} Years Old`;
  };

  const rememberThreads = (next: Post[], cursor: ThreadCursor | null, older: boolean) => {
    postsRef.current = next;
    threadCursorRef.current = cursor;
    hasOlderRef.current = older;
    setPosts(next);
    setHasOlderThreads(older);
  };

  const fetchPosts = useCallback(
    async (profileUser: string, activeUser: string, mode: "reset" | "older" | "refresh" = "refresh") => {
      const gen = mode === "reset" ? ++wallGen.current : wallGen.current;
      try {
        if (mode === "older") {
          const cursor = threadCursorRef.current;
          if (!cursor) return;
          setLoadingOlderThreads(true);
          const { rows, hasOlder } = await fetchThreadRows(supabase, profileUser, cursor);
          if (gen !== wallGen.current) return;
          const hydrated = await hydrateThreads(supabase, rows, activeUser);
          if (gen !== wallGen.current) return;
          const seen = new Set(postsRef.current.map((post) => post.id));
          const next = [...postsRef.current, ...hydrated.filter((post) => !seen.has(post.id))];
          rememberThreads(next, threadCursor(rows) || cursor, hasOlder);
          return;
        }

        const { rows, hasOlder } = await fetchThreadRows(supabase, profileUser, null);
        if (gen !== wallGen.current) return;
        if (mode === "reset") {
          const hydrated = await hydrateThreads(supabase, rows, activeUser);
          if (gen !== wallGen.current) return;
          rememberThreads(hydrated, threadCursor(rows), hasOlder);
          return;
        }

        const pageIds = new Set(rows.map((row) => row.id));
        const kept = postsRef.current.filter((post) => !pageIds.has(post.id) && post.profile_username.toLowerCase() === profileUser.toLowerCase());
        let olderRows: { id: string; username: string; profile_username: string; content: string; image_url: string | null; created_at: string }[] = [];
        if (kept.length) {
          const { data } = await supabase.from("posts").select("id, username, profile_username, content, image_url, created_at").in("id", kept.map((post) => post.id));
          const byId = new Map((data || []).map((row: { id: string; username: string; profile_username: string; content: string; image_url: string | null; created_at: string }) => [row.id, row]));
          olderRows = kept.flatMap((post) => {
            const row = byId.get(post.id);
            return row && !isHiddenThought(row.content) ? [row] : [];
          });
        }
        const hydrated = await hydrateThreads(supabase, [...rows, ...olderRows], activeUser);
        if (gen !== wallGen.current) return;
        const oldest = hydrated[hydrated.length - 1];
        rememberThreads(hydrated, oldest ? { created_at: oldest.created_at, id: oldest.id } : null, kept.length > 0 ? hasOlderRef.current : hasOlder);
      } catch (err) {
        console.error("Error fetching posts:", err);
      } finally {
        setLoadingOlderThreads(false);
      }
    },
    [supabase]
  );

  const fetchGallery = useCallback(
    async (profileUser: string, activeUser: string) => {
      const formatted = await loadProfileGallery(supabase, profileUser, activeUser);
      if (formatted) setGalleryImages(formatted);
    },
    [supabase]
  );

  const loadProfileAndData = useCallback(async () => {
    try {
      const session = await readSession(supabase);

      if (!session) {
        router.push("/login");
        return;
      }

      const account = await loadAccountProfile(supabase, session.user);
      const loggedInUsername = account.username;
      setCurrentUserProfile(account.profile);

      setCurrentUsername(loggedInUsername);
      const targetProfileUser = targetUsernameFromRoute ? targetUsernameFromRoute.trim() : loggedInUsername;
      const { data: matches } = await supabase.from("profiles").select("*").ilike("username", targetProfileUser);
      let profileData = (matches || []).find((row) => row.username?.toLowerCase() === targetProfileUser.toLowerCase()) || matches?.[0] || null;
      if (!profileData && targetProfileUser.includes(" ")) {
        const [first, ...rest] = targetProfileUser.split(/\s+/);
        const last = rest.join(" ");
        const { data: byName } = await supabase
          .from("profiles")
          .select("*")
          .ilike("first_name", first)
          .ilike("last_name", last)
          .limit(1);
        profileData = byName?.[0] || null;
      }

      if (profileData) {
        setProfile(profileData);
        await fetchPosts(profileData.username, loggedInUsername, "reset");
        await fetchGallery(profileData.username, loggedInUsername);
      } else {
        setProfile(null);
      }
    } catch (err) {
      console.error("Failed to load profile data", err);
    } finally {
      setLoading(false);
    }
  }, [router, supabase, targetUsernameFromRoute, fetchPosts, fetchGallery]);

  useEffect(() => {
    loadProfileAndData();
  }, [loadProfileAndData]);

  useEffect(() => {
    if (!profile?.username || !currentUsername) return;
    const refresh = () => {
      void fetchPosts(profile.username, currentUsername);
      void fetchGallery(profile.username, currentUsername);
    };
    window.addEventListener("deez-donated", refresh);
    return () => window.removeEventListener("deez-donated", refresh);
  }, [profile?.username, currentUsername, fetchPosts, fetchGallery]);

  useEffect(() => {
    if (!profile?.username || !currentUsername) return;

    const channel = supabase
      .channel(`user-profile-wall-gallery-${profile.username}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "posts" },
        () => {
          fetchPosts(profile.username, currentUsername);
          fetchGallery(profile.username, currentUsername);
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "post_likes" },
        () => {
          fetchPosts(profile.username, currentUsername);
          fetchGallery(profile.username, currentUsername);
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "post_comments" },
        () => {
          fetchPosts(profile.username, currentUsername);
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "comment_likes" },
        () => {
          fetchPosts(profile.username, currentUsername);
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "donation_likes" },
        () => {
          fetchPosts(profile.username, currentUsername);
          fetchGallery(profile.username, currentUsername);
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "reply_earnings" },
        () => {
          fetchPosts(profile.username, currentUsername);
          fetchGallery(profile.username, currentUsername);
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "profile_gallery" },
        () => {
          fetchGallery(profile.username, currentUsername);
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "gallery_likes" },
        () => {
          fetchGallery(profile.username, currentUsername);
        }
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "profiles" },
        (payload) => {
          if (profile?.username && payload.new.username.toLowerCase() === profile.username.toLowerCase()) {
            setProfile(payload.new);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [profile?.username, currentUsername, supabase, fetchPosts, fetchGallery]);

  const { accumulatedMs: liveSessionMs } = useSessionTimer();
  const isOwnProfile =
    currentUsername.toLowerCase() === profile?.username?.toLowerCase() ||
    Boolean(currentUserProfile?.user_id && profile?.user_id && currentUserProfile.user_id === profile.user_id);
  const photoCardRef = useRef<HTMLDivElement>(null);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const photoInfoRef = useRef<HTMLDivElement>(null);
  const gemLabelRef = useRef<HTMLDivElement>(null);
  useFitProfilePhoto(photoCardRef, photoInfoRef, false, Boolean(profile) && !loading, gemLabelRef, Boolean(profile?.username && !isOwnProfile && currentUsername));

  useEffect(() => {
    setBlockedByThem(false);
    setIBlockedThem(false);
    if (!profile?.username || !currentUsername || isOwnProfile) return;
    const read = ++blockRead.current;
    let active = true;
    async function checkBlocks() {
      const theirs = await loadCard(supabase, profile.username);
      const mine = await loadCard(supabase, currentUsername);
      if (!active || blockRead.current !== read) return;
      const blockedName = (name: unknown, target: string) => String(name || "").toLowerCase() === target.toLowerCase();
      setBlockedByThem(theirs.blocks.some((name) => blockedName(name, currentUsername)));
      setIBlockedThem(mine.blocks.some((name) => blockedName(name, profile.username)));
    }
    checkBlocks();
    return () => {
      active = false;
    };
  }, [profile?.username, currentUsername, isOwnProfile, supabase]);

  const friendPair = useRef("");
  const loadFriendship = useCallback(async () => {
    const pair = !profile?.username || !currentUsername || isOwnProfile ? "" : `${currentUsername.toLowerCase()}\n${profile.username.toLowerCase()}`;
    friendPair.current = pair;
    if (!pair || !profile?.username) {
      setFriendship(null);
      return;
    }
    const { data } = await supabase
      .from("friendships")
      .select("id, status, sender_username, receiver_username")
      .or(`sender_username.eq.${currentUsername},receiver_username.eq.${currentUsername}`);
    if (friendPair.current !== pair) return;
    const mine = currentUsername.toLowerCase();
    const theirs = profile.username.toLowerCase();
    const row = (data || []).find((item) => {
      const names = [String(item.sender_username || "").toLowerCase(), String(item.receiver_username || "").toLowerCase()];
      return names.includes(mine) && names.includes(theirs);
    });
    if (friendPair.current !== pair) return;
    setFriendship(row ? { id: String(row.id), status: String(row.status || ""), sender: String(row.sender_username || "") } : null);
  }, [profile?.username, currentUsername, isOwnProfile, supabase]);

  useEffect(() => {
    const pair = !profile?.username || !currentUsername || isOwnProfile ? "" : `${currentUsername.toLowerCase()}\n${profile.username.toLowerCase()}`;
    if (friendPair.current !== pair) setFriendship(null);
    void loadFriendship();
    if (!profile?.username || !currentUsername || isOwnProfile) return;
    const channel = supabase
      .channel(`profile-friend-${currentUsername}-${profile.username}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "friendships" }, () => {
        void loadFriendship();
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadFriendship, profile?.username, currentUsername, isOwnProfile, supabase]);

  const addFriend = async () => {
    if (friendBusy || !profile?.username || !currentUsername || friendship) return;
    setFriendBusy(true);
    const { error } = await supabase.from("friendships").insert({
      sender_username: currentUsername,
      receiver_username: profile.username,
      status: "pending",
    });
    if (error && error.code !== "23505") {
      openSiteNotice("Friend request", "Failed to send request: " + error.message);
    } else if (!error) {
      pushAlert(supabase, profile.username, `${atName(currentUsername)} sent a friend request`, currentUsername);
    }
    await loadFriendship();
    setFriendBusy(false);
  };

  const acceptFriend = async () => {
    if (friendBusy || !friendship) return;
    setFriendBusy(true);
    const { error } = await supabase.from("friendships").update({ status: "accepted" }).eq("id", friendship.id);
    if (error) openSiteNotice("Friend request", "Failed to accept request: " + error.message);
    await loadFriendship();
    setFriendBusy(false);
  };

  const askFriendChange = (title: string, message: string, actionType: string) => {
    if (!friendship) return;
    const relationId = friendship.id;
    setConfirmModal({
      isOpen: true,
      title,
      message,
      onConfirm: async () => {
        setFriendBusy(true);
        const { error } = await supabase.from("friendships").delete().eq("id", relationId);
        if (error) openSiteNotice("Friend request", `Failed to ${actionType} request: ` + error.message);
        await loadFriendship();
        setFriendBusy(false);
      },
    });
  };
  const isFemale = profile?.gender?.toLowerCase() === "female";
  const ownerThoughts = posts.filter(
    (post) => post.username.toLowerCase() === profile?.username?.toLowerCase()
  );

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const file = files[0];



    if (file.size > 10 * 1024 * 1024) {
      openSiteNotice("Photo not added", "Profile picture size exceeds 10MB limit. Please choose a smaller image.");
      e.target.value = "";
      return;
    }

    setUploadingAvatar(true);
    try {
      const compressedAvatar = await compressImageFile(file, {
        maxSizeMB: 0.1,
        maxWidthOrHeight: 500,
      });

      const avatarType = compressedAvatar.type?.startsWith("image/") ? compressedAvatar.type : "image/jpeg";
      const avatarExt = avatarType.includes("png") ? "png" : avatarType.includes("webp") ? "webp" : "jpg";
      const fileName = `avatar-${Date.now()}.${avatarExt}`;
      const filePath = `${currentUsername}/${fileName}`;
      const { error: uploadError } = await supabase.storage
        .from("profile-photos")
        .upload(filePath, compressedAvatar, { contentType: avatarType, upsert: true });

      if (uploadError) throw uploadError;

      const {
        data: { publicUrl },
      } = supabase.storage.from("profile-photos").getPublicUrl(filePath);

      const savedUrl = await saveProfilePhoto(supabase, profile, publicUrl);
      await retireReplacedAvatar(supabase, profile?.photo_url, savedUrl);

      setProfile((prev: any) => ({ ...prev, photo_url: savedUrl }));
      await fetchGallery(profile.username, currentUsername);
    } catch (err: any) {
      openSiteNotice("Upload failed", "Failed to update profile picture: " + (err.message || err));
    } finally {
      setUploadingAvatar(false);
      e.target.value = "";
    }
  };

  const galleryUploads = useRef(0);
  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const picked = input.files?.[0];
    if (!picked) return;
    input.value = "";

    if (!isOwnProfile) {
      openSiteNotice("Photo not added", "You can only upload pictures to your own gallery.");
      return;
    }

    let file: File;
    try {
      file = await snapshotImageFile(picked);
    } catch (err: any) {
      openSiteNotice("Upload failed", "Failed to upload image: " + (err.message || err));
      return;
    }

    const userUploadedCount = galleryImages.filter(
      (img) => img.id !== "avatar" && img.username.toLowerCase() === currentUsername.toLowerCase()
    ).length;

    if (userUploadedCount + galleryUploads.current >= 50) {
      openSiteNotice("Photo not added", "You have reached the maximum limit of 50 uploaded pictures for this profile.");
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      openSiteNotice("Photo not added", "File size exceeds 10MB limit. Please choose a smaller image.");
      return;
    }

    galleryUploads.current += 1;
    setUploadingImage(true);
    void enqueueGalleryUpload(async () => {
      try {
        const saved = await uploadGalleryPhoto(supabase, file, profile.username, currentUsername);
        setGalleryImages((prev) => pinProfilePhoto([saved, ...prev.filter((item) => item.id !== saved.id)], profile?.photo_url));
        await fetchGallery(profile.username, currentUsername);
      } catch (err: any) {
        openSiteNotice("Upload failed", "Failed to upload image: " + (err.message || err));
      } finally {
        galleryUploads.current = Math.max(0, galleryUploads.current - 1);
        if (galleryUploads.current === 0) setUploadingImage(false);
      }
    });
  };

  const confirmDeleteImage = (img: GalleryItem) => {
    if (profile?.photo_url && img.image_url === profile.photo_url) {
      openSiteNotice("Profile photo", "Set another gallery photo as your profile photo before deleting this one.");
      return;
    }
    setConfirmModal({
      isOpen: true,
      title: "Delete Image Confirmation",
      message: "Are you sure you want to delete this image?",
      onConfirm: async () => {
        const stored = mediaStorageRef(img.image_url);
        if (stored) {
          await supabase.storage.from(stored.bucket).remove([stored.path]);
        }
        const { error } = await supabase.from("profile_gallery").delete().eq("id", img.id);
        if (error) {
          openSiteNotice("Couldn't delete", "Failed to delete image: " + error.message);
        } else {
          setSelectedGalleryImage((open) => (open?.id === img.id ? null : open));
          if (profile?.username && currentUsername) {
            await fetchGallery(profile.username, currentUsername);
          }
        }
      },
    });
  };

  const makeProfilePhoto = async (imageUrl: string) => {
    if (!profile || !isOwnProfile || imageUrl === profile.photo_url) return;
    try {
      const savedUrl = await saveProfilePhoto(supabase, profile, imageUrl);
      setProfile((prev: any) => ({ ...prev, photo_url: savedUrl }));
      await fetchGallery(profile.username, currentUsername);
    } catch (err: any) {
      openSiteNotice("Profile photo", err?.message || "Profile picture was not saved.");
    }
  };

  const handleCreatePost = async (text: string, file: File | null) => {
    if (!isOwnProfile || (!text.trim() && !file) || !currentUsername || !profile?.username) return false;

    setPosting(true);
    try {
      let uploadedImageUrl: string | null = null;

      if (file) {
        const optimizedFile = await compressImageFile(file, {
          maxSizeMB: 0.35,
          maxWidthOrHeight: 1440,
        });
        const imageType = optimizedFile.type?.startsWith("image/") ? optimizedFile.type : "image/webp";
        const extension = imageType.includes("png") ? "png" : imageType.includes("webp") ? "webp" : "jpg";
        const fileName = `post-${Math.random().toString(36).substring(2)}-${Date.now()}.${extension}`;
        const filePath = `${profile.username}/posts/${fileName}`;

        const { error: uploadError } = await supabase.storage
          .from(MEDIA_BUCKET)
          .upload(filePath, optimizedFile, { contentType: imageType, upsert: false });

        if (uploadError) throw uploadError;

        const {
          data: { publicUrl },
        } = supabase.storage.from(MEDIA_BUCKET).getPublicUrl(filePath);

        uploadedImageUrl = publicUrl;
      }

      const { error } = await supabase.from("posts").insert({
        profile_username: profile.username,
        username: currentUsername,
        content: clipGraphemes(text.trim(), THREAD_POST_CHAR_LIMIT) || (uploadedImageUrl ? " " : ""),
        image_url: uploadedImageUrl,
      });

      if (error) {
        if (uploadedImageUrl) {
          const stored = mediaStorageRef(uploadedImageUrl);
          if (stored) await supabase.storage.from(stored.bucket).remove([stored.path]);
        }
        throw error;
      }

      await fetchPosts(profile.username, currentUsername);
      return true;
    } catch (err: any) {
      openSiteNotice("Post not created", "Failed to create post: " + (err.message || err));
      return false;
    } finally {
      setPosting(false);
    }
  };

  const confirmDeletePost = (post: Post) => {
    setConfirmModal({
      isOpen: true,
      title: "Delete Thought Confirmation",
      message: "Are you sure you want to delete this thread?",
      onConfirm: async () => {
        if (post.image_url) {
          const stored = mediaStorageRef(post.image_url);
          if (stored) {
            await supabase.storage.from(stored.bucket).remove([stored.path]);
          }
        }
        const { error } = await supabase.from("posts").delete().eq("id", post.id);
        if (error) {
          openSiteNotice("Couldn't delete", "Failed to delete post: " + error.message);
        } else {
          setSelectedThread((open) => (open?.id === post.id ? null : open));
          if (profile?.username && currentUsername) {
            await fetchPosts(profile.username, currentUsername);
          }
        }
      },
    });
  };

  const saveThreadPhoto = (post: Post) => {
    if (!isOwnProfile || !post.image_url || !currentUsername || !profile?.username) return;
    void (async () => {
      try {
        const result = await addThreadImageToGallery(supabase, post.id, currentUsername);
        openSiteNotice(
          result === "added" ? "Added to your gallery" : "In your gallery",
          result === "added" ? "The photo is in your gallery." : "That photo is already in your gallery."
        );
        await fetchGallery(profile.username, currentUsername);
      } catch (err: any) {
        openSiteNotice("Photo not added", err?.message || "That photo was not added.");
      }
    })();
  };

  const handleAddComment = async (postId: string, text?: string) => {
    const commentText = (text ?? "").trim();
    if (!commentText || !currentUsername) return false;
    const result = await sendReply(supabase, "thread", postId, commentText, currentUsername);
    if ("error" in result) {
      if (/credit|fund/i.test(result.error)) openCreditNotice(result.error);
      else openSiteNotice("Comment not sent", result.error);
      return false;
    }
    const post = posts.find((item) => item.id === postId);
    pushAlert(supabase, post?.username, `${atName(currentUsername)} replied to your post`, currentUsername);
    if (profile?.username) await fetchPosts(profile.username, currentUsername);
    return result.cents;
  };

  const handleReplyToComment = async (postId: string, parentId: string, text: string) => {
    if (!text || !currentUsername) return false;
    const result = await sendReply(supabase, "thread", postId, text, currentUsername, parentId);
    if ("error" in result) {
      if (/credit|fund/i.test(result.error)) openCreditNotice(result.error);
      else openSiteNotice("Reply not sent", result.error);
      return false;
    }
    const post = posts.find((item) => item.id === postId);
    const parent = post ? findInComments(post.comments, parentId) : undefined;
    pushAlert(supabase, parent?.username, `${atName(currentUsername)} replied to your comment`, currentUsername);
    if (post && parent?.username.toLowerCase() !== post.username.toLowerCase()) {
      pushAlert(supabase, post.username, `${atName(currentUsername)} replied on your thread`, currentUsername);
    }
    if (profile?.username) await fetchPosts(profile.username, currentUsername);
    return result.cents;
  };

  const confirmDeleteComment = (commentId: string) => {
    if (donationTargetId(commentId)) {
      const donor = posts.flatMap((item) => item.donors || []).find((item) => `donation:${item.id}` === commentId);
      const prompt = donationRefundPrompt(donor || { username: "", cents: 0 }, "thread");
      setConfirmModal({
        isOpen: true,
        title: prompt.title,
        message: prompt.message,
        refund: prompt.refund,
        confirmLabel: prompt.label,
        onConfirm: async () => {
          const result = await refundDonation(supabase, commentId);
          if ("error" in result) {
            if (/credit|fund/i.test(result.error)) openCreditNotice(result.error);
            else openSiteNotice("Couldn't refund", result.error);
            return;
          }
          if (result.charged) {
            showDebit(result.cents);
            setProfile((prev: { balance_cents?: number } | null) =>
              prev ? { ...prev, balance_cents: Math.max(0, (prev.balance_cents || 0) - result.cents) } : prev
            );
          }
          if (profile?.username && currentUsername) {
            await fetchPosts(profile.username, currentUsername);
            await fetchGallery(profile.username, currentUsername);
          }
        },
      });
      return;
    }
    const comment = findInComments(posts.flatMap((item) => item.comments), commentId);
    const post = posts.find((item) => findInComments(item.comments, commentId));
    const owns = Boolean(post && post.username.toLowerCase() === currentUsername.toLowerCase());
    const prompt = commentDeletePrompt(comment || { username: currentUsername, earned: 0 }, currentUsername, owns, isAdminUsername(currentUsername));
    setConfirmModal({
      isOpen: true,
      title: prompt.title,
      message: prompt.message,
      refund: prompt.refund,
      confirmLabel: prompt.label,
      onConfirm: async () => {
        const result = await removeReply(supabase, commentId);
        if ("error" in result) {
          if (/credit|fund/i.test(result.error)) openCreditNotice(result.error);
          else openSiteNotice("Couldn't remove", result.error);
          return;
        }
        if (result.charged) {
          showDebit(result.cents);
          setProfile((prev: { balance_cents?: number } | null) =>
            prev ? { ...prev, balance_cents: Math.max(0, (prev.balance_cents || 0) - result.cents) } : prev
          );
        }
        if (profile?.username && currentUsername) await fetchPosts(profile.username, currentUsername);
      },
    });
  };

  const handleSelectReaction = (postId: string, reactionType: string, existingReaction: string | null) => {
    if (!currentUsername || !profile?.username) return;
    const me = currentUsername;
    const owner = profile.username;
    const removing = sameReaction(existingReaction, reactionType);
    const author = posts.find((item) => item.id === postId)?.username;
    setPosts((prev) => prev.map((post) => (post.id === postId ? withReaction(post, me, reactionType) : post)));
    void (async () => {
      if (removing) {
        await supabase.from("post_likes").delete().eq("post_id", postId).eq("username", me);
      } else {
        const { error } = await supabase.from("post_likes").upsert(
          { post_id: postId, username: me, reaction_type: reactionType },
          { onConflict: "post_id,username" }
        );
        if (!error) pushAlert(supabase, author, `${atName(me)} reacted to your post`, me);
      }
      await fetchPosts(owner, me);
    })();
  };

  const handleSelectCommentReaction = async (
    commentId: string,
    reactionType: string,
    existingReaction: string | null
  ) => {


    if (!currentUsername || !profile?.username) return;
    const me = currentUsername;
    const owner = profile.username;
    const donor = posts.flatMap((item) => item.donors || []).find((item) => `donation:${item.id}` === commentId);
    const comment = findInComments(posts.flatMap((item) => item.comments), commentId);
    setPosts((prev) => prev.map((post) => ({
      ...post,
      comments: mapCommentTree(post.comments, commentId, (item) => withReaction(item, me, reactionType)),
      donors: (post.donors || []).map((item) => (`donation:${item.id}` === commentId ? withReaction(item, me, reactionType) : item)),
    })));
    void (async () => {
      if (donationTargetId(commentId)) {
        const step = await toggleDonationReaction(supabase, commentId, me, reactionType, donor?.userReaction || existingReaction);
        if (step === "added" && donor) pushAlert(supabase, donor.username, `${atName(me)} reacted to your comment`, me);
      } else {
        const step = await setOneReaction(supabase, "comment_likes", "comment_id", commentId, me, reactionType, comment?.userReaction || existingReaction);
        if (step === "added") pushAlert(supabase, comment?.username, `${atName(me)} reacted to your comment`, me);
      }
      await fetchPosts(owner, me);
    })();
  };

  const handleSelectGalleryReaction = (
    galleryId: string,
    reactionType: string,
    existingReaction: string | null
  ) => {
    if (!currentUsername || !profile?.username) return;
    const me = currentUsername;
    const owner = profile.username;
    const removing = sameReaction(existingReaction, reactionType);
    const photo = galleryImages.find((item) => item.id === galleryId);
    setGalleryImages((prev) => prev.map((item) => (item.id === galleryId ? withReaction(item, me, reactionType) : item)));
    void (async () => {
      if (removing) {
        await supabase.from("gallery_likes").delete().eq("gallery_id", galleryId).eq("username", me);
      } else {
        const { error } = await supabase.from("gallery_likes").upsert(
          { gallery_id: galleryId, username: me, reaction_type: reactionType },
          { onConflict: "gallery_id,username" }
        );
        if (!error) {
          pushAlert(supabase, photo?.profile_username || owner, `${atName(me)} reacted to your photo`, me);
          pushAlert(supabase, photo?.username, `${atName(me)} reacted to your photo`, me);
        }
      }
      await fetchGallery(owner, me);
    })();
  };

  const handleAddGalleryComment = async (galleryId: string, typed?: string) => {
    const text = (typed ?? "").trim();
    if (!text || !currentUsername || !profile?.username) return false;
    const result = await sendReply(supabase, "photo", galleryId, text, currentUsername);
    if ("error" in result) {
      if (/credit|fund/i.test(result.error)) openCreditNotice(result.error);
      else openSiteNotice("Comment not sent", result.error);
      return false;
    }
    const photo = galleryImages.find((item) => item.id === galleryId);
    pushAlert(supabase, photo?.profile_username || profile.username, `${atName(currentUsername)} commented on your photo`, currentUsername);
    pushAlert(supabase, photo?.username, `${atName(currentUsername)} commented on your photo`, currentUsername);
    await fetchGallery(profile.username, currentUsername);
    return result.cents;
  };

  const handleReplyToGalleryComment = async (galleryId: string, parentId: string, text: string) => {
    if (!text || !currentUsername || !profile?.username) return false;
    const result = await sendReply(supabase, "photo", galleryId, text, currentUsername, parentId);
    if ("error" in result) {
      if (/credit|fund/i.test(result.error)) openCreditNotice(result.error);
      else openSiteNotice("Reply not sent", result.error);
      return false;
    }
    const photo = galleryImages.find((item) => item.id === galleryId);
    const parent = photo ? findInComments(photo.comments, parentId) : undefined;
    pushAlert(supabase, parent?.username, `${atName(currentUsername)} replied to your comment`, currentUsername);
    const owner = photo?.profile_username || profile.username;
    if (parent?.username.toLowerCase() !== owner.toLowerCase()) {
      pushAlert(supabase, owner, `${atName(currentUsername)} replied on your photo`, currentUsername);
    }
    if (photo && parent?.username.toLowerCase() !== photo.username.toLowerCase() && photo.username.toLowerCase() !== owner.toLowerCase()) {
      pushAlert(supabase, photo.username, `${atName(currentUsername)} replied on your photo`, currentUsername);
    }
    await fetchGallery(profile.username, currentUsername);
    return result.cents;
  };

  const handleSelectGalleryCommentReaction = async (
    commentId: string,
    reactionType: string,
    existingReaction: string | null
  ) => {
    if (!currentUsername || !profile?.username) return;
    const me = currentUsername;
    const owner = profile.username;
    const donor = galleryImages.flatMap((item) => item.donors || []).find((item) => `donation:${item.id}` === commentId);
    const comment = findInComments(galleryImages.flatMap((item) => item.comments), commentId);
    setGalleryImages((prev) => prev.map((item) => ({
      ...item,
      comments: mapCommentTree(item.comments, commentId, (row) => withReaction(row, me, reactionType)),
      donors: (item.donors || []).map((row) => (`donation:${row.id}` === commentId ? withReaction(row, me, reactionType) : row)),
    })));
    void (async () => {
      if (donationTargetId(commentId)) {
        const step = await toggleDonationReaction(supabase, commentId, me, reactionType, donor?.userReaction || existingReaction);
        if (step === "added" && donor) pushAlert(supabase, donor.username, `${atName(me)} reacted to your photo comment`, me);
      } else {
        const step = await setOneReaction(supabase, "post_likes", "post_id", commentId, me, reactionType, comment?.userReaction || existingReaction);
        if (step === "added") pushAlert(supabase, comment?.username, `${atName(me)} reacted to your photo comment`, me);
      }
      await fetchGallery(owner, me);
    })();
  };

  const confirmDeleteGalleryComment = (commentId: string) => {
    if (donationTargetId(commentId)) {
      const donor = galleryImages.flatMap((item) => item.donors || []).find((item) => `donation:${item.id}` === commentId);
      const prompt = donationRefundPrompt(donor || { username: "", cents: 0 }, "photo");
      setConfirmModal({
        isOpen: true,
        title: prompt.title,
        message: prompt.message,
        refund: prompt.refund,
        confirmLabel: prompt.label,
        onConfirm: async () => {
          const result = await refundDonation(supabase, commentId);
          if ("error" in result) {
            if (/credit|fund/i.test(result.error)) openCreditNotice(result.error);
            else openSiteNotice("Couldn't refund", result.error);
            return;
          }
          if (result.charged) {
            showDebit(result.cents);
            setProfile((prev: { balance_cents?: number } | null) =>
              prev ? { ...prev, balance_cents: Math.max(0, (prev.balance_cents || 0) - result.cents) } : prev
            );
          }
          if (profile?.username && currentUsername) {
            await fetchPosts(profile.username, currentUsername);
            await fetchGallery(profile.username, currentUsername);
          }
        },
      });
      return;
    }
    const comment = findInComments(galleryImages.flatMap((item) => item.comments), commentId);
    const photo = galleryImages.find((item) => findInComments(item.comments, commentId));
    const owns = Boolean(photo && (photo.username.toLowerCase() === currentUsername.toLowerCase() || photo.profile_username?.toLowerCase() === currentUsername.toLowerCase()));
    const prompt = commentDeletePrompt(comment || { username: currentUsername, earned: 0 }, currentUsername, owns, isAdminUsername(currentUsername));
    setConfirmModal({
      isOpen: true,
      title: prompt.title,
      message: prompt.message,
      refund: prompt.refund,
      confirmLabel: prompt.label,
      onConfirm: async () => {
        const result = await removePhotoComment(supabase, commentId);
        if ("error" in result) {
          if (/credit|fund/i.test(result.error)) openCreditNotice(result.error);
          else openSiteNotice("Couldn't delete", result.error);
          return;
        }
        if (result.charged) showDebit(result.cents);
        if (result.refunded && photo && profile?.username?.toLowerCase() === photo.username.toLowerCase()) {
          setProfile((prev: { balance_cents?: number } | null) =>
            prev ? { ...prev, balance_cents: Math.max(0, (prev.balance_cents || 0) - result.cents) } : prev
          );
        }
        if (profile?.username && currentUsername) await fetchGallery(profile.username, currentUsername);
      },
    });
  };

  const formatTimestamp = (isoString: string) => {
    const date = new Date(isoString);
    if (isNaN(date.getTime())) return "";
    return date
      .toLocaleDateString("en-AU", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      })
      .toLowerCase();
  };

  if (loading) {
    return <div className="py-20 text-center text-xs font-semibold text-gray-500">Loading User Profile...</div>;
  }

  if (!profile) {
    return (
      <div className="py-20 text-center text-xs font-semibold text-scarlet">
        Profile &quot;{targetUsernameFromRoute}&quot; not found.
      </div>
    );
  }

  const showProfileActions = Boolean(profile.username && !isOwnProfile && currentUsername);

  return (
    <div className="space-y-6">
      {blockedByThem && !isOwnProfile && (
        <div className="rounded-lg border border-gray-200 bg-white p-4 text-xs text-gray-700">
          <Handle name={profile.username} /> has blocked you. You can still view this profile. Messages stay blocked.
        </div>
      )}
      {iBlockedThem && (
        <div className="rounded-lg border border-gray-200 bg-white p-4 text-xs text-gray-700">
          You blocked <Handle name={profile?.username} />. You can still view this profile. Unblock them before sending a message.
        </div>
      )}
      {profileMessage && currentUsername && (
        <MiniMessenger viewer={currentUsername} username={profile.username} onClose={() => setProfileMessage(false)} />
      )}
      {/* Profile Header Identity Card */}
      <div ref={photoCardRef} className="relative bg-white rounded-lg border border-gray-200 shadow-sm p-4 sm:p-6">
        {profile?.username && (
          <ProfileThought supabase={supabase} username={profile.username} mine={isOwnProfile} />
        )}
        <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 sm:gap-x-6">
        <div className="col-start-1 row-start-1 flex items-stretch">
        {showProfileActions && (
          <div className="relative flex h-[calc(var(--photo-w,6rem)*4/3)] w-[calc(var(--photo-w,6rem)*4/15)] shrink-0 flex-col divide-y divide-brand-deep rounded-l-lg border border-r-0 border-gray-300 bg-brand shadow-inner">
            <button
              type="button"
              title={`Message ${atName(profile.username)}`}
              aria-label={`Message ${atName(profile.username)}`}
              className="flex min-h-0 w-full flex-1 cursor-pointer items-center justify-center rounded-tl-[7px] text-gray-900 transition hover:bg-brand-hover"
              onClick={() => setProfileMessage(true)}
            >
              <MessagesIcon className="h-[58%] w-[58%]" />
            </button>
            <div className="relative flex min-h-0 flex-1">
              {giftDebits.map((float) => (
                <span
                  key={float.id}
                  className="chat-debit-float text-outline-white pointer-events-none fixed z-[60] whitespace-nowrap font-mono text-sm font-black text-scarlet"
                  style={{ left: float.left, top: float.top }}
                >
                  -{formatCredit(float.cents)}
                </span>
              ))}
              <button
                ref={giftButtonRef}
                type="button"
                title="Send a gift"
                aria-label="Send a gift"
                className="flex h-full w-full cursor-pointer items-center justify-center text-gray-900 transition hover:bg-brand-hover"
                onClick={() => setShowGifts((prev) => !prev)}
              >
                <svg viewBox="0 0 24 24" className="h-[58%] w-[58%]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="3" y="8" width="18" height="4" rx="1" />
                  <path d="M5 12v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8M12 8v13M12 8H8.5a2.5 2.5 0 1 1 0-5C11 3 12 8 12 8Zm0 0h3.5a2.5 2.5 0 1 0 0-5C13 3 12 8 12 8Z" />
                </svg>
              </button>
              {showGifts && (
                <GiftPicker
                  className="absolute left-full top-0 z-20 ml-2 w-[min(calc(100vw-2rem),22rem)]"
                  onPick={async (gift) => {
                    if (!currentUsername || giftLockRef.current) return;
                    giftLockRef.current = true;
                    let result: { data: any; error: { message: string } | null };
                    try {
                      result = await supabase.rpc("send_gift", {
                        p_recipient: profile.username,
                        p_gift_id: gift.id,
                        p_timestamp_str: stamp(),
                      });
                    } finally {
                      giftLockRef.current = false;
                    }
                    if (result.error) {
                      openCreditNotice(result.error.message);
                      return;
                    }
                    window.dispatchEvent(new CustomEvent("deez-paid"));
                    showGiftDebit(Number(result.data?.cents) || gift.cents);
                    pushAlert(supabase, profile.username, `${atName(currentUsername)} sent ${gift.name}`, currentUsername);
                    setShowGifts(false);
                  }}
                  onClose={() => setShowGifts(false)}
                />
              )}
            </div>
            <button
              type="button"
              title="Trade a pet"
              aria-label="Trade a pet"
              className="flex min-h-0 w-full flex-1 cursor-pointer items-center justify-center text-gray-900 transition hover:bg-brand-hover"
              onClick={() => {
                setShowGifts(false);
                setShowPets(true);
              }}
            >
              <PetTradeHandIcon className="h-[58%] w-[58%]" />
            </button>
            <button
              type="button"
              title={iBlockedThem ? `Unblock ${atName(profile.username)}` : `Block ${atName(profile.username)}`}
              aria-label={iBlockedThem ? `Unblock ${atName(profile.username)}` : `Block ${atName(profile.username)}`}
              aria-pressed={iBlockedThem}
              className={`flex min-h-0 w-full flex-1 cursor-pointer items-center justify-center transition ${
                iBlockedThem ? "bg-scarlet text-white hover:bg-scarlet-dark" : "text-gray-900 hover:bg-brand-hover"
              }`}
              onClick={async () => {
                if (profile.username.toLowerCase() === currentUsername.toLowerCase()) return;
                const read = ++blockRead.current;
                const mine = await loadCard(supabase, currentUsername);
                const alreadyBlocked = mine.blocks.some((name) => name.toLowerCase() === profile.username.toLowerCase());
                const blocks = alreadyBlocked
                  ? mine.blocks.filter((name) => name.toLowerCase() !== profile.username.toLowerCase())
                  : [...mine.blocks, profile.username];
                const error = await patchCard(supabase, currentUsername, { blocks });
                if (error) {
                  openSiteNotice("Something went wrong", error);
                  return;
                }
                if (blockRead.current === read) setIBlockedThem(!alreadyBlocked);
              }}
            >
              <svg viewBox="0 0 24 24" className="h-[58%] w-[58%]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                <circle cx="12" cy="12" r="9" />
                <path d="m5.6 5.6 12.8 12.8" />
              </svg>
            </button>
            <button
              type="button"
              title={`Report ${atName(profile.username)}`}
              aria-label={`Report ${atName(profile.username)}`}
              className="flex min-h-0 w-full flex-1 cursor-pointer items-center justify-center rounded-bl-[7px] text-gray-900 transition hover:bg-brand-hover"
              onClick={() => {
                setReportReason("");
                setReportSent(false);
                setShowReport(true);
              }}
            >
              <svg viewBox="0 0 24 24" className="h-[58%] w-[58%]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M5 21V4M5 4h12l-2.5 4.5L17 13H5" />
              </svg>
            </button>
          </div>
        )}
        <div className="contents">
          <div
            className={`relative w-[var(--photo-w,6rem)] h-[calc(var(--photo-w,6rem)*4/3)] select-none ${showProfileActions ? "rounded-r-lg" : "rounded-lg"} bg-gray-100 border-[3px] overflow-hidden shadow-inner flex items-center justify-center shrink-0`}
            style={gemBorderStyle(profile?.balance_cents)}
          >
            <button
              type="button"
              className={`absolute inset-0 ${profile?.photo_url ? "cursor-pointer" : "cursor-default"}`}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                if (!profile?.photo_url) return;
                const first = galleryImages.find((img) => img.image_url === profile.photo_url) || galleryImages[0];
                if (first) setSelectedGalleryImage(first);
              }}
            >
              {profile?.photo_url ? (
                <img src={profile.photo_url} alt="Profile Identity" draggable={false} className="pointer-events-none h-full w-full object-cover" />
              ) : (
                <span className="text-xs text-gray-400">No Image</span>
              )}
            </button>
            {isOwnProfile && (
              <>
                <button
                  type="button"
                  title="Change photo"
                  onClick={() => setPhotoChoiceOpen(true)}
                  className="absolute bottom-1 right-1 z-10 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-black/70 text-sm text-white shadow"
                >
                  {uploadingAvatar ? "…" : <Emoji emoji="📷" animated={false} className="h-4 w-4 -translate-y-[1.4px]" align="" />}
                </button>
                <input
                  ref={avatarInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleAvatarUpload}
                  disabled={uploadingAvatar}
                  className="hidden"
                />
              </>
            )}
          </div>
        </div>
        </div>
        <div className="contents">
          <div ref={gemLabelRef} className={`col-start-1 row-start-2 w-[var(--photo-w,6rem)] pt-1.5 ${showProfileActions ? "ml-[calc(var(--photo-w,6rem)*4/15)]" : ""}`}>
            <GemMember
              compact
              own={isOwnProfile}
              username={profile.username}
              balanceCents={typeof profile.balance_cents === "number" ? profile.balance_cents : null}
              onBalance={(cents) => setProfile((prev: { balance_cents?: number } | null) => prev ? { ...prev, balance_cents: cents } : prev)}
            />
          </div>
          <TimeRankBadge
            supabase={supabase}
            username={profile.username}
            totalSeconds={isOwnProfile ? Math.floor(liveSessionMs / 1000) : profile.membership_started_at ? membershipSeconds(profile.membership_started_at, Number(profile.membership_bonus_seconds) || 0) : Number(profile.accumulated_session_seconds) || 0}
          />
          <div ref={photoInfoRef} className="col-start-2 row-span-2 row-start-1 min-w-0 space-y-1.5 self-start pr-11 text-left sm:pr-14">
            <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
              {isOwnProfile ? (
                <Link
                  href={`/user/${encodeURIComponent(profile?.username || "")}`}
                  onClick={() => pinPageTop()}
                  className={`inline-block min-w-0 max-w-full px-2 py-1 sm:px-3 rounded-lg text-sm sm:text-lg font-black uppercase [overflow-wrap:anywhere] tracking-wide text-gray-900 shadow-2xs hover:underline ${
                    isFemale ? "bg-pink-200" : "bg-blue-200"
                  }`}
                >
                  {isAdminUsername(profile?.username)
                    ? <Handle name={profile?.username} />
                    : `${profile?.first_name || "Account"} ${profile?.last_name || ""}`}
                </Link>
              ) : currentUsername.toLowerCase() === "kingdavid" && !isAdminUsername(profile?.username) ? (
                <button
                  type="button"
                  onClick={() => {
                    router.push(`/user/${profile?.username}`);
                    pinPageTop();
                  }}
                  className={`inline-block min-w-0 max-w-full cursor-pointer px-2 py-1 sm:px-3 rounded-lg text-left text-sm sm:text-lg font-black uppercase [overflow-wrap:anywhere] tracking-wide text-gray-900 shadow-2xs hover:underline ${
                    isFemale ? "bg-pink-200" : "bg-blue-200"
                  }`}
                >
                  {`${profile?.first_name || "Account"} ${profile?.last_name || ""}`}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    router.push(`/user/${profile?.username}`);
                    pinPageTop();
                  }}
                  className={`inline-block min-w-0 max-w-full cursor-pointer px-2 py-1 sm:px-3 rounded-lg text-left text-sm sm:text-lg font-black uppercase [overflow-wrap:anywhere] tracking-wide text-gray-900 shadow-2xs hover:underline ${
                    isFemale ? "bg-pink-200" : "bg-blue-200"
                  }`}
                >
                  <Handle name={profile?.username} />
                </button>
              )}
              {showProfileActions && (
                <ProfileFriendButton
                  busy={friendBusy}
                  status={friendship?.status || null}
                  sentByMe={Boolean(friendship && friendship.sender.toLowerCase() === currentUsername.toLowerCase())}
                  name={profile.username}
                  onAdd={() => {
                    const name = profile.username;
                    setConfirmModal({
                      isOpen: true,
                      title: "Add Friend",
                      message: `Add ${atName(name)} as a friend?`,
                      confirmLabel: "Add",
                      positive: true,
                      onConfirm: () => addFriend(),
                    });
                  }}
                  onAccept={() => void acceptFriend()}
                  onCancel={() => askFriendChange("Cancel Friend Request", `Are you sure you want to cancel your friend request to ${atName(profile.username)}?`, "cancel")}
                  onReject={() => askFriendChange("Reject Friend Request", `Are you sure you want to reject ${atName(profile.username)}'s friend request?`, "reject")}
                  onRemove={() => askFriendChange("Remove Friend", `Are you sure you want to remove ${atName(profile.username)} from your friends list?`, "remove")}
                />
              )}
            </div>
            <ProfileBalance
              own={isOwnProfile}
              balanceCents={typeof profile.balance_cents === "number" ? profile.balance_cents : null}
              onBalance={(cents) => setProfile((prev: { balance_cents?: number } | null) => prev ? { ...prev, balance_cents: cents } : prev)}
            />
            <div className="flex items-center gap-1.5">
              {(showProfileActions || isOwnProfile) && (
                <button
                  type="button"
                  onClick={() => openPayDialog(isOwnProfile ? "" : profile.username)}
                  title={isOwnProfile ? "Pay someone" : `Pay ${atName(profile.username)}`}
                  aria-label={isOwnProfile ? "Pay someone" : `Pay ${atName(profile.username)}`}
                  className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full border border-gray-300 bg-brand text-gray-900 shadow-inner transition hover:bg-brand-hover sm:h-7 sm:w-7"
                >
                  <span className="text-xs font-bold leading-none sm:text-sm">⇄</span>
                </button>
              )}
              <p className={`min-w-0 text-[11px] sm:text-xs font-mono font-bold [overflow-wrap:anywhere] ${isFemale ? "text-pink-600" : "text-blue-600"}`}>
                Payment ID:{" "}
                {isOwnProfile ? (
                  <Handle name={profile?.username} />
                ) : (
                  <button type="button" onClick={() => openPayDialog(profile?.username || "")} className="cursor-pointer hover:underline">
                    <Handle name={profile?.username} />
                  </button>
                )}
              </p>
            </div>
            <div className="text-[11px] text-gray-600 space-y-0.5 pt-1 font-medium [overflow-wrap:anywhere]">
              <p>{calculateAge(profile?.dob)}</p>
              <p>
                {profile?.city || "N/A"}, {profile?.country || "N/A"}
              </p>
              <p>{profile?.religion || "N/A"}</p>
              <p>{profile?.employment_status || "N/A"}</p>
            </div>
          </div>
        </div>
        </div>
        {profile?.username && (
          <ProfileViews supabase={supabase} username={profile.username} mine={isOwnProfile} viewer={currentUsername} />
        )}
      </div>

      {profile?.username && (
        <>
          <ProfileAbout supabase={supabase} username={profile.username} mine={isOwnProfile} />
        </>
      )}

      {/* Gallery Section */}
      <div className="bg-white rounded-lg border border-gray-200 shadow-sm p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-gray-900"><Handle name={profile?.username} />&apos;s Gallery</h2>
          {isOwnProfile && (
            <label
              className={`px-4 py-1.5 rounded-lg text-xs font-bold bg-brand hover:bg-brand-hover text-gray-900 shadow-sm transition cursor-pointer flex items-center gap-2 ${
                uploadingImage ? "opacity-50 cursor-not-allowed" : ""
              }`}
            >
              <span>{uploadingImage ? "Uploading..." : "+ Upload Image"}</span>
              <input
                type="file"
                accept="image/*"
                onChange={handleImageUpload}
                disabled={uploadingImage}
                className="hidden"
              />
            </label>
          )}
        </div>

        {/* Gallery Grid */}
        <div>
          {galleryImages.length === 0 ? (
            <div className="py-8 text-center text-xs text-gray-400 font-medium italic border border-dashed border-gray-200 rounded-lg">
              No photos uploaded to this profile gallery yet (Max 50 images per person, compressed automatically).
            </div>
          ) : (
            <div className={galleryGridClass(galleryImages.length)}>
              {galleryImages.map((img) => {
                const isProfilePhoto = Boolean(profile.photo_url) && img.image_url === profile.photo_url;
                const canDeletePhoto =
                  img.id !== "avatar" &&
                  !isProfilePhoto &&
                  (isOwnProfile ||
                    currentUsername.toLowerCase() === "kingdavid" ||
                    img.username.toLowerCase() === currentUsername.toLowerCase());
                return (
                <div key={img.id} className="flex min-w-0 flex-col self-start rounded-xl border border-gray-200 bg-gray-50">
                  <div className="relative z-20 border-b border-gray-200 bg-white px-1 py-1.5">
                    <div className="flex h-4 items-center gap-0.5">
                      <span className="min-w-0 flex-1 truncate font-mono text-xs leading-none text-gray-400">
                        {new Date(img.created_at).getFullYear() >= 2000 ? formatTimestamp(img.created_at) : ""}
                      </span>
                      <ActionMenu
                        dock
                        faint
                        donate={currentUsername.toLowerCase() === img.username.toLowerCase() ? undefined : { kind: "photo", targetId: img.id, authorUsername: img.username }}
                        onDonated={() => {
                          if (profile?.username) {
                            void fetchGallery(profile.username, currentUsername);
                            void fetchPosts(profile.username, currentUsername);
                          }
                        }}
                        deleteLabel="Delete photo"
                        onSetProfile={isOwnProfile && !isProfilePhoto ? () => void makeProfilePhoto(img.image_url) : undefined}
                        onChangeProfile={isOwnProfile && isProfilePhoto ? () => setPhotoChoiceOpen(true) : undefined}
                        onDelete={canDeletePhoto ? () => confirmDeleteImage(img) : undefined}
                        forward={{
                          kind: "photo",
                          profileUsername: img.profile_username || profile.username,
                          itemId: img.id,
                          senderUsername: currentUsername,
                          authorUsername: img.username,
                        }}
                      />
                    </div>
                  </div>
                  <GalleryThumb
                    src={img.image_url}
                    onOpen={() => setSelectedGalleryImage(img)}
                    overlay={
                      <>
                        {isProfilePhoto ? <ProfileMark compact /> : null}
                        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex min-w-0 justify-end p-2">
                          <FitReplyTally cents={img.earned} />
                        </div>
                      </>
                    }
                  />
                  <div className="min-w-0 overflow-hidden border-t border-gray-200 bg-white px-2.5 py-1.5">
                    <StampReactions
                      likes={img.likes}
                      username={currentUsername}
                      onSelect={(emoji) => handleSelectGalleryReaction(img.id, emoji, img.userReaction)}
                      wide
                      icons="card"
                      yours
                    />
                  </div>
                </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {selectedGalleryImage && (() => {
        const photo = galleryImages.find((img) => img.id === selectedGalleryImage.id) || selectedGalleryImage;
        return (
          <GalleryPhotoDialog
            photo={photo}
            focusCommentId={focusCommentId}
            username={currentUsername}
            onClose={() => setSelectedGalleryImage(null)}
            onReact={(emoji) => handleSelectGalleryReaction(photo.id, emoji, photo.userReaction)}
            onReactComment={(commentId, emoji) => {
              const comment = findInComments(photo.comments, commentId);
              void handleSelectGalleryCommentReaction(commentId, emoji, comment?.userReaction || null);
            }}
            onReply={(commentId, text) => handleReplyToGalleryComment(photo.id, commentId, text)}
            onSubmit={(text) => handleAddGalleryComment(photo.id, text)}
            authorTheme={profile?.theme}
            canDelete={(comment) =>
              isOwnProfile ||
              currentUsername.toLowerCase() === "kingdavid" ||
              comment.username.toLowerCase() === currentUsername.toLowerCase()
            }
            onDeleteComment={confirmDeleteGalleryComment}
            isProfilePhoto={Boolean(profile.photo_url) && photo.image_url === profile.photo_url}
            onUseAsProfile={isOwnProfile ? () => makeProfilePhoto(photo.image_url) : undefined}
            onChangeProfile={isOwnProfile ? () => setPhotoChoiceOpen(true) : undefined}
            onDelete={
              photo.id !== "avatar" &&
              !(Boolean(profile.photo_url) && photo.image_url === profile.photo_url) &&
              (isOwnProfile ||
                currentUsername.toLowerCase() === "kingdavid" ||
                photo.username.toLowerCase() === currentUsername.toLowerCase())
                ? () => confirmDeleteImage(photo)
                : undefined
            }
            onDonated={() => {
              if (profile?.username) {
                void fetchGallery(profile.username, currentUsername);
                void fetchPosts(profile.username, currentUsername);
              }
            }}
          />
        );
      })()}

      {selectedThread && (() => {
        const thread = posts.find((item) => item.id === selectedThread.id) || selectedThread;
        return (
          <ThreadDialog
            post={thread}
            focusCommentId={focusCommentId}
            username={currentUsername}
            onClose={() => setSelectedThread(null)}
            onReact={(emoji) => handleSelectReaction(thread.id, emoji, thread.userReaction)}
            onReactComment={(commentId, emoji) => {
              const comment = findInComments(thread.comments, commentId);
              void handleSelectCommentReaction(commentId, emoji, comment?.userReaction || null);
            }}
            onReply={(commentId, text) => handleReplyToComment(thread.id, commentId, text)}
            onSubmit={(text) => handleAddComment(thread.id, text)}
            authorTheme={profile?.theme}
            canDeleteComment={(comment) =>
              currentUsername.toLowerCase() === "kingdavid" ||
              comment.username.toLowerCase() === currentUsername.toLowerCase()
            }
            onDeleteComment={confirmDeleteComment}
            onDelete={
              currentUsername.toLowerCase() === "kingdavid" ||
              thread.username.toLowerCase() === currentUsername.toLowerCase()
                ? () => confirmDeletePost(thread)
                : undefined
            }
            onAddToGallery={isOwnProfile && thread.image_url ? () => saveThreadPhoto(thread) : undefined}
            inGallery={isOwnProfile && galleryImages.some((img) => img.source_post_id === thread.id)}
            onDonated={() => {
              if (profile?.username) {
                void fetchGallery(profile.username, currentUsername);
                void fetchPosts(profile.username, currentUsername);
              }
            }}
            atFirstComment={threadAtFirstComment}
          />
        );
      })()}

      {/* Timeline Section */}
      <div className="bg-white rounded-lg border border-gray-200 shadow-sm p-6 space-y-6">
        <h2 className="text-sm font-bold text-gray-900"><Handle name={profile?.username} />&apos;s threads</h2>

        {isOwnProfile && <ThreadWriteBox username={atName(currentUsername)} posting={posting} photos={galleryImages} onPost={handleCreatePost} />}

        {/* Posts Feed */}
        <div className="space-y-4">
          {ownerThoughts.length === 0 ? (
            <div className="py-10 text-center text-xs text-gray-400 font-medium italic">
              &ldquo;Like a blank slate, so are the thoughts of some&rdquo;
            </div>
          ) : (
            ownerThoughts.map((post) => {
              const orderedComments = repliesWithDonors(post.comments, post.donors);
              const visibleComments = orderedComments.slice(-3);
              const earlierComments = orderedComments.length - visibleComments.length;
              return (
                <div
                  key={post.id}
                  onClick={() => openThread(post, false)}
                  className="relative cursor-default rounded-xl border border-gray-200 bg-white shadow-2xs"
                >
                  <div className="overflow-hidden rounded-xl">
                  <div className="flex cursor-pointer items-start border-b-2 border-brand bg-white">
                    <div className="min-w-0 flex-1 px-2.5 py-2 pr-8">
                      <PersonName username={post.username} />
                      <p className="mt-1 font-mono text-[10px] leading-none text-gray-400">{formatTimestamp(post.created_at)}</p>
                    </div>
                  </div>
                  {(post.content || "").trim() && post.image_url ? (
                    <div className="cursor-pointer whitespace-pre-wrap break-words px-2.5 py-2 text-left text-base font-medium leading-8 text-gray-800 [overflow-wrap:anywhere]">
                      <ThreadCardText text={post.content || ""} emojiClassName="h-6 w-6" profileAuthor={post.username} onOpen={() => openThread(post, false)} />
                    </div>
                  ) : null}
                  {post.image_url ? (
                    <div className="relative cursor-pointer bg-white">
                      <FeedThreadPhoto src={post.image_url} />
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex min-w-0 justify-end p-2">
                        <FitReplyTally cents={post.earned} />
                      </div>
                    </div>
                  ) : (
                    <div className="relative min-h-16 cursor-pointer bg-white px-2.5 py-3">
                      <div className="whitespace-pre-wrap break-words pb-5 text-left text-base font-medium leading-8 text-gray-800 [overflow-wrap:anywhere]">
                        <ThreadCardText text={post.content || ""} emojiClassName="h-6 w-6" profileAuthor={post.username} onOpen={() => openThread(post, false)} />
                      </div>
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex min-w-0 justify-end p-2">
                        <FitReplyTally cents={post.earned} />
                      </div>
                    </div>
                  )}

                  <div
                    className="cursor-default space-y-3 border-t-2 border-brand px-2.5 pt-3 pb-3"
                    onClick={(event) => event.stopPropagation()}
                    onPointerDown={(event) => event.stopPropagation()}
                  >
                    <StampReactions
                      likes={post.likes}
                      username={currentUsername}
                      onSelect={(emoji) => handleSelectReaction(post.id, emoji, post.userReaction)}
                      wide
                      icons="gallery"
                      yours
                    />
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        openThread(post, true);
                      }}
                      className="cursor-pointer text-left text-[11px] font-black uppercase tracking-wide text-gray-500 hover:underline"
                    >
                      Comments ({countComments(post.comments) + (post.donors?.length || 0)})
                    </button>
                    {orderedComments.length > 0 && (
                      <div>
                        {earlierComments > 0 && (
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              openThread(post, true);
                            }}
                            className="mb-0.5 block cursor-pointer text-[11px] font-semibold text-[#a16207] hover:underline"
                          >
                            {earlierComments === 1 ? "1 earlier comment" : `${earlierComments} earlier comments`}
                          </button>
                        )}
                        <ReplyList
                          comments={visibleComments}
                          author={post.username}
                          authorTheme={profile?.theme}
                          viewer={currentUsername}
                          onReact={(commentId, emoji) => {
                            const comment = findInComments(post.comments, commentId);
                            void handleSelectCommentReaction(commentId, emoji, comment?.userReaction || null);
                          }}
                          canDelete={(comment) =>
                            isOwnProfile ||
                            currentUsername.toLowerCase() === "kingdavid" ||
                            comment.username.toLowerCase() === currentUsername.toLowerCase()
                          }
                          onDelete={confirmDeleteComment}
                          onReply={(commentId, text) => handleReplyToComment(post.id, commentId, text)}
                          replyDepth={2}
                          onReplyingChange={(open) => setReplyingPost((current) => (open ? post.id : current === post.id ? null : current))}
                          earnedOn={{ kind: "thread", id: post.id }}
                          forward={{
                            kind: "thread",
                            profileUsername: post.profile_username || post.username,
                            itemId: post.id,
                            senderUsername: currentUsername,
                            authorUsername: post.username,
                          }}
                        />
                      </div>
                    )}

                    {/* Add Comment Input Form */}
                    {replyingPost !== post.id && <div className={orderedComments.length > 0 ? "!mt-0" : ""}>
                      <QuietReply
                        onSubmit={(text) => handleAddComment(post.id, text)}
                        paying={currentUsername.toLowerCase() !== post.username.toLowerCase()}
                      />
                    </div>}
                  </div>
                  </div>
                  <div
                    className="absolute top-2 right-3 z-20"
                    onClick={(event) => event.stopPropagation()}
                    onPointerDown={(event) => event.stopPropagation()}
                  >
                    <ActionMenu
                      dock
                      donate={currentUsername.toLowerCase() === post.username.toLowerCase() ? undefined : { kind: "thread", targetId: post.id, authorUsername: post.username }}
                      onDonated={() => {
                        if (profile?.username) {
                          void fetchGallery(profile.username, currentUsername);
                          void fetchPosts(profile.username, currentUsername);
                        }
                      }}
                      deleteLabel="Delete thread"
                      onDelete={
                        currentUsername.toLowerCase() === "kingdavid" ||
                        post.username.toLowerCase() === currentUsername.toLowerCase()
                          ? () => confirmDeletePost(post)
                          : undefined
                      }
                      onAddToGallery={isOwnProfile && post.image_url ? () => saveThreadPhoto(post) : undefined}
                      inGallery={isOwnProfile && galleryImages.some((img) => img.source_post_id === post.id)}
                      copyText={post.content}
                      forward={{
                        kind: "thread",
                        profileUsername: post.profile_username || post.username,
                        itemId: post.id,
                        senderUsername: currentUsername,
                        authorUsername: post.username,
                      }}
                    />
                  </div>
                </div>
              );
            })
          )}
          {hasOlderThreads && (
            <button
              type="button"
              disabled={loadingOlderThreads}
              onClick={() => {
                if (profile?.username && currentUsername) void fetchPosts(profile.username, currentUsername, "older");
              }}
              className="w-full cursor-pointer rounded-xl border border-gray-200 bg-white py-2.5 text-xs font-bold text-gray-800 shadow-2xs hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loadingOlderThreads ? "Loading..." : "Older threads"}
            </button>
          )}
        </div>
      </div>

      {showReport && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-[300]">
          <div className="bg-white rounded-xl shadow-2xl border border-gray-200 w-full max-w-sm overflow-hidden text-left">
            <div className="bg-[#000000] text-white p-4 flex justify-between items-center font-bold">
              <h3 className="text-base font-bold text-white">{reportSent ? "Report sent" : "Report"}</h3>
              <button
                type="button"
                onClick={() => setShowReport(false)}
                className="text-gray-400 hover:text-white text-lg leading-none cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="h-1 bg-brand" />
            <div className="p-5 space-y-4">
              {reportSent ? (
                <p className="text-xs text-gray-700 font-medium leading-relaxed">
                  Your report about <span className="font-bold"><Handle name={profile?.username} /></span> was sent to the admin.
                </p>
              ) : (
                <>
                  <p className="text-xs text-gray-700 font-medium leading-relaxed">
                    Tell the admin what happened with <span className="font-bold"><Handle name={profile?.username} /></span>.
                  </p>
                  <textarea
                    value={reportReason}
                    onChange={(event) => setReportReason(event.target.value)}
                    rows={4}
                    placeholder="Report reason"
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-xs text-gray-900 outline-none focus:border-brand"
                  />
                </>
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowReport(false)}
                  className={`${reportSent ? "w-full" : "w-1/2"} py-2 rounded text-xs font-semibold border border-gray-300 hover:bg-gray-100 transition cursor-pointer text-gray-700`}
                >
                  {reportSent ? "Close" : "Cancel"}
                </button>
                {!reportSent && (
                  <button
                    type="button"
                    onClick={async () => {
                      const reason = reportReason.trim();
                      if (!reason || !profile?.username) return;
                      await supabase.from("messages").insert({
                        sender_username: currentUsername,
                        recipient_username: "KingDavid",
                        content: `Report ${atName(profile.username)}: ${reason}`,
                        is_read: false,
                        reactions: {},
                      });
                      setReportSent(true);
                    }}
                    className="w-1/2 py-2 rounded text-xs font-bold bg-brand hover:bg-brand-hover text-gray-900 shadow transition cursor-pointer disabled:opacity-50"
                    disabled={!reportReason.trim()}
                  >
                    Send report
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Warning Modal */}
      {warningModalOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-[300] p-4">
          <div className="bg-white rounded-xl max-w-sm w-full overflow-hidden shadow-2xl border border-gray-200 text-left">
            <div className="bg-[#000000] text-white p-4 flex justify-between items-center font-bold">
              <h3 className="text-base font-bold text-white">Account Pending</h3>
              <button type="button" onClick={() => setWarningModalOpen(false)} className="text-gray-400 hover:text-white text-lg leading-none cursor-pointer">✕</button>
            </div>
            <div className="h-1 bg-brand" />
            <div className="p-5 space-y-4">
              <p className="text-xs text-gray-700 font-medium leading-relaxed">{warningMessage}</p>
              <button
                type="button"
                onClick={() => setWarningModalOpen(false)}
                className="w-full py-2 rounded text-xs font-bold bg-brand hover:bg-brand-hover text-gray-900 shadow transition cursor-pointer"
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}

      <ProfilePhotoChoice
        open={photoChoiceOpen}
        photos={galleryImages}
        currentUrl={profile?.photo_url}
        onClose={() => setPhotoChoiceOpen(false)}
        onUpload={() => {
          setPhotoChoiceOpen(false);
          avatarInputRef.current?.click();
        }}
        onPick={(imageUrl) => {
          setPhotoChoiceOpen(false);
          void makeProfilePhoto(imageUrl);
        }}
      />
      {/* Confirmation Modal */}
      {confirmModal.isOpen && createPortal(
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-[530] p-4">
          <div className="bg-white rounded-xl max-w-sm w-full overflow-hidden shadow-2xl border border-gray-200 text-left">
            <div className="bg-[#000000] text-white p-4 flex justify-between items-center font-bold">
              <h3 className="text-base font-bold text-white">{confirmModal.title}</h3>
              <button type="button" onClick={() => setConfirmModal((prev) => ({ ...prev, isOpen: false }))} className="text-gray-400 hover:text-white text-lg leading-none cursor-pointer">✕</button>
            </div>
            <div className="h-1 bg-brand" />
            <div className="p-5 space-y-4">
              <p className="text-xs text-gray-700 font-medium leading-relaxed">{confirmModal.message}</p>
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setConfirmModal((prev) => ({ ...prev, isOpen: false }))}
                  className="w-1/2 py-2 rounded text-xs font-semibold border border-gray-300 hover:bg-gray-100 transition cursor-pointer text-gray-700"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={async (event) => {
                    if (confirmModal.refund) aimDebit(event.currentTarget);
                    const action = confirmModal.onConfirm;
                    await action();
                    if (confirmModal.refund) await debitSeen();
                    setConfirmModal((prev) => ({ ...prev, isOpen: false }));
                  }}
                  className={`flex w-1/2 items-center justify-center gap-1.5 py-2 rounded text-xs font-bold shadow transition cursor-pointer ${confirmModal.refund || confirmModal.positive ? "bg-brand text-gray-900 hover:bg-brand-hover" : "bg-scarlet text-white hover:bg-scarlet-dark"}`}
                >
                  {confirmModal.refund && <RefundGlyph className="h-3.5 w-3.5" />}
                  {confirmModal.confirmLabel || "Confirm"}
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
      {showPets && currentUsername && profile?.username && (
        <PetTradeDialog
          viewer={currentUsername}
          recipient={profile.username}
          onClose={() => setShowPets(false)}
          onSent={() => setProfileMessage(true)}
        />
      )}
    </div>
  );
}

export default function UserProfilePage() {
  return (
    <Suspense fallback={<div className="py-20 text-center text-xs font-semibold text-gray-500">Loading User Profile...</div>}>
      <UserProfileContent />
    </Suspense>
  );
}