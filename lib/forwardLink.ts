export type ForwardKind = "thread" | "photo";

export type ForwardLink = {
  kind: ForwardKind;
  username: string;
  id: string;
  commentId?: string;
};

const FORWARD_PATH = /^\/user\/([^/?#]+)\?(thread|photo)=([^&\s]+)(?:&comment=([^&\s]+))?$/;

export function forwardPath(kind: ForwardKind, username: string, id: string, commentId?: string) {
  const path = `/user/${encodeURIComponent(username)}?${kind}=${encodeURIComponent(id)}`;
  return commentId ? `${path}&comment=${encodeURIComponent(commentId)}` : path;
}

function forwardSource(text: string) {
  const trimmed = text.trim();
  if (!/^https?:\/\//i.test(trimmed)) return trimmed;
  try {
    const url = new URL(trimmed);
    const host = url.hostname.replace(/^www\./i, "").toLowerCase();
    if (host !== "deezchats.com") return trimmed;
    return `${url.pathname}${url.search}`;
  } catch {
    return trimmed;
  }
}

export function parseForwardLink(text: string | null | undefined): ForwardLink | null {
  const match = forwardSource(text || "").match(FORWARD_PATH);
  if (!match) return null;
  let username = match[1];
  let id = match[3];
  try {
    username = decodeURIComponent(username);
    id = decodeURIComponent(id);
  } catch {
    return null;
  }
  if (!username || !/^[A-Za-z0-9_-]+$/.test(id)) return null;
  let commentId: string | undefined = match[4];
  if (commentId) {
    try {
      commentId = decodeURIComponent(commentId);
    } catch {
      commentId = undefined;
    }
  }
  if (commentId && !/^[A-Za-z0-9_-]+$/.test(commentId)) commentId = undefined;
  return { kind: match[2] === "photo" ? "photo" : "thread", username, id, commentId };
}

export function forwardLabel(kind: ForwardKind) {
  return kind === "photo" ? "Forwarded photo" : "Forwarded thread";
}
