"use client";

import { useEffect, useState } from "react";
import { atName } from "@/components/AdminBadge";
import { createBrowserClient } from "@supabase/ssr";
import { useRouter } from "next/navigation";
import { parseGift, parsePhotoComment, parsePhotoReply } from "@/lib/socialUpgrade";
import { readSession } from "@/lib/authSession";
import { utcDay } from "@/lib/utc";
import { watchWhenVisible } from "@/lib/liveVisibility";

interface AlertItem {
  id: string;
  text: string;
  href: string;
}

export default function NotificationsPage() {
  const router = useRouter();
  const supabase = createBrowserClient(
    "https://bucijzexpxsuxvsnwwyu.supabase.co",
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ1Y2lqemV4cHhzdXh2c253d3l1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODg5MzM2NjAsImV4cCI6MjEwNDUwOTY2MH0.Gr34yXf6UDlZq54nEKZAvaUCnfXla26LoVSH3YY5u1M"
  );
  const [items, setItems] = useState<AlertItem[]>([]);
  const [username, setUsername] = useState("");

  useEffect(() => {
    async function load() {
      const session = await readSession(supabase);
      if (!session?.user) {
        router.push("/login");
        return;
      }
      const { data: profile } = await supabase.from("profiles").select("username").eq("user_id", session.user.id).maybeSingle();
      const username = session.user.email?.toLowerCase() === "admin@admin.com" ? "KingDavid" : profile?.username;
      if (!username) return;
      setUsername(username);

      const next: AlertItem[] = [];
      const { data: requests } = await supabase
        .from("friendships")
        .select("id, sender_username, status")
        .ilike("receiver_username", username)
        .eq("status", "pending");
      requests?.forEach((row: { id: string; sender_username: string }) => {
        next.push({ id: `friend-${row.id}`, text: `${atName(row.sender_username)} sent a friend request`, href: "/friends" });
      });

      const { data: messages } = await supabase
        .from("messages")
        .select("id, sender_username, content")
        .eq("recipient_username", username)
        .eq("is_read", false)
        .order("created_at", { ascending: false })
        .limit(30);
      messages?.forEach((row: { id: string; sender_username: string; content: string }) => {
        const gift = parseGift(row.content);
        if (!gift) return;
        next.push({ id: `msg-${row.id}`, text: `${atName(row.sender_username)} sent ${gift.name}`, href: "/messages" });
      });

      const { data: views } = await supabase
        .from("posts")
        .select("id, content, created_at")
        .eq("profile_username", username)
        .like("content", "DEEZVIEW|%")
        .order("created_at", { ascending: false })
        .limit(10);
      const seenViews = new Set<string>();
      views?.forEach((row: { id: string; content: string; created_at: string }) => {
        const name = row.content.split("|")[1] || "";
        const day = row.content.split("|")[2] || utcDay(row.created_at);
        const key = `${name.toLowerCase()}|${day}`;
        if (!name || name.toLowerCase() === username.toLowerCase() || seenViews.has(key)) return;
        seenViews.add(key);
        next.push({ id: `view-${row.id}`, text: `${atName(name)} viewed your profile`, href: `/user/${name}` });
      });

      const isMe = (name?: string) => name?.toLowerCase() === username.toLowerCase();
      const { data: myPosts } = await supabase
        .from("posts")
        .select("id, profile_username, content")
        .ilike("username", username)
        .order("created_at", { ascending: false })
        .limit(80);
      const visiblePosts = (myPosts || []).filter((post) => post.content && !String(post.content).startsWith("DEEZ"));
      const myPostIds = visiblePosts.map((post) => post.id);
      if (myPostIds.length > 0) {
        const { data: replies } = await supabase
          .from("post_comments")
          .select("id, post_id, username, parent_id")
          .in("post_id", myPostIds)
          .order("created_at", { ascending: false })
          .limit(20);
        replies?.forEach((row) => {
          if (isMe(row.username)) return;
          const post = visiblePosts.find((item) => item.id === row.post_id);
          const href = `/user/${post?.profile_username || username}`;
          if (row.parent_id) next.push({ id: `reply-${row.id}`, text: `${atName(row.username)} replied on your thread`, href });
          else next.push({ id: `reply-${row.id}`, text: `${atName(row.username)} replied to your post`, href });
        });
        const { data: postReactions } = await supabase
          .from("post_likes")
          .select("post_id, username")
          .in("post_id", myPostIds)
          .limit(30);
        postReactions?.forEach((row) => {
          if (isMe(row.username)) return;
          const post = visiblePosts.find((item) => item.id === row.post_id);
          next.push({ id: `postlike-${row.post_id}-${row.username}`, text: `${atName(row.username)} reacted to your post`, href: `/user/${post?.profile_username || username}` });
        });
      }

      const { data: myComments } = await supabase
        .from("post_comments")
        .select("id, post_id")
        .ilike("username", username)
        .order("created_at", { ascending: false })
        .limit(40);
      const myCommentIds = (myComments || []).map((comment) => comment.id);
      if (myCommentIds.length > 0) {
        const { data: commentReplies } = await supabase
          .from("post_comments")
          .select("id, username, parent_id")
          .in("parent_id", myCommentIds)
          .order("created_at", { ascending: false })
          .limit(20);
        commentReplies?.forEach((row) => {
          if (isMe(row.username)) return;
          next.push({ id: `commentreply-${row.id}`, text: `${atName(row.username)} replied to your comment`, href: `/user/${username}` });
        });
      }
      if (myCommentIds.length > 0) {
        const { data: commentReactions } = await supabase
          .from("comment_likes")
          .select("comment_id, username")
          .in("comment_id", myCommentIds)
          .limit(30);
        commentReactions?.forEach((row) => {
          if (isMe(row.username)) return;
          next.push({ id: `commentlike-${row.comment_id}-${row.username}`, text: `${atName(row.username)} reacted to your comment`, href: `/user/${username}` });
        });
      }

      const { data: myPhotos } = await supabase
        .from("profile_gallery")
        .select("id, profile_username, username")
        .or(`username.ilike.${username},profile_username.ilike.${username}`)
        .limit(80);
      const photoIds = (myPhotos || []).map((photo) => photo.id);
      if (photoIds.length > 0) {
        const { data: photoReactions } = await supabase
          .from("gallery_likes")
          .select("gallery_id, username")
          .in("gallery_id", photoIds)
          .limit(30);
        photoReactions?.forEach((row) => {
          if (isMe(row.username)) return;
          const photo = myPhotos?.find((item) => item.id === row.gallery_id);
          next.push({ id: `photolike-${row.gallery_id}-${row.username}`, text: `${atName(row.username)} reacted to your photo`, href: `/user/${photo?.profile_username || username}` });
        });
      }
      const { data: photoComments } = await supabase
        .from("posts")
        .select("id, username, content, profile_username")
        .like("content", "DEEZPHOTO|%")
        .order("created_at", { ascending: false })
        .limit(30);
      photoComments?.forEach((row) => {
        const parsed = parsePhotoComment(row.content);
        if (!parsed || isMe(row.username)) return;
        const photo = myPhotos?.find((item) => item.id === parsed.galleryId);
        if (!photo && !isMe(row.profile_username)) return;
        next.push({ id: `photocomment-${row.id}`, text: `${atName(row.username)} commented on your photo`, href: `/user/${row.profile_username}` });
      });
      const { data: photoReplies } = await supabase
        .from("posts")
        .select("id, username, content, profile_username")
        .like("content", "DEEZPHOTOREPLY|%")
        .order("created_at", { ascending: false })
        .limit(30);
      photoReplies?.forEach((row) => {
        const parsed = parsePhotoReply(row.content);
        if (!parsed || isMe(row.username)) return;
        const photo = myPhotos?.find((item) => item.id === parsed.galleryId);
        if (!photo && !isMe(row.profile_username)) return;
        const mine = photo?.username?.toLowerCase() === username.toLowerCase() || photo?.profile_username?.toLowerCase() === username.toLowerCase() || isMe(row.profile_username);
        next.push({
          id: `photoreply-${row.id}`,
          text: mine ? `${atName(row.username)} replied on your photo` : `${atName(row.username)} replied to your comment`,
          href: `/user/${row.profile_username}`,
        });
      });

      const { data: rankAlerts } = await supabase
        .from("posts")
        .select("id, content")
        .ilike("username", username)
        .like("content", "DEEZRANK|%")
        .order("created_at", { ascending: false })
        .limit(20);
      rankAlerts?.forEach((row) => {
        next.push({ id: `rank-${row.id}`, text: row.content.slice("DEEZRANK|".length), href: "/guide" });
      });
      setItems(next);
    }
    void load();

    const stopLive = username
      ? watchWhenVisible(() => {
          const channel = supabase
            .channel("notifications-realtime")
            .on("postgres_changes", { event: "*", schema: "public", table: "friendships", filter: `receiver_username=eq.${username}` }, () => {
              void load();
            })
            .on("postgres_changes", { event: "*", schema: "public", table: "friendships", filter: `sender_username=eq.${username}` }, () => {
              void load();
            })
            .on("postgres_changes", { event: "*", schema: "public", table: "messages", filter: `recipient_username=eq.${username}` }, () => {
              void load();
            })
            .on("postgres_changes", { event: "INSERT", schema: "public", table: "posts", filter: `profile_username=eq.${username}` }, () => {
              void load();
            })
            .subscribe();
          return () => {
            supabase.removeChannel(channel);
          };
        })
      : () => {};

    const onAlert = () => void load();
    const onVisible = () => {
      if (document.visibilityState === "visible") void load();
    };
    window.addEventListener("deez-alert", onAlert);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("deez-alert", onAlert);
      document.removeEventListener("visibilitychange", onVisible);
      stopLive();
    };
  }, [router, supabase, username]);

  return (
    <div className="bg-white rounded-lg border border-gray-200 p-6 space-y-3">
      <h1 className="text-base font-bold text-gray-900">Alerts</h1>
      {items.length === 0 ? (
        <p className="text-xs text-gray-500">No alerts yet.</p>
      ) : (
        items.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => router.push(item.href)}
            className="w-full text-left border border-gray-100 rounded-lg px-3 py-2 text-xs text-gray-800 hover:border-brand cursor-pointer"
          >
            {item.text}
          </button>
        ))
      )}
    </div>
  );
}
