/** Wording for a message, room post, comment, or reply that has been removed. */

export function removalNotice(role: "self" | "moderator" | "author" | "user", viewer: string, actor: string) {
  const me = viewer.trim().toLowerCase();
  const who = actor.trim().replace(/^@/, "").toLowerCase();
  const byModerator = role === "moderator" || who === "kingdavid";
  if (byModerator) {
    return me === "kingdavid" ? "You removed this message" : "Moderator removed this message";
  }
  if (me && me === who) return "You removed this message";
  return "User removed this message";
}

export function isRemovedMarker(value: string | null | undefined) {
  const text = value || "";
  return text === "Message removed" || text === "DEEZREMOVED" || text.startsWith("DEEZREMOVED|");
}

/** A stored quote preview, or a room row, turned into the line this viewer should read. */
export function removedLine(stored: string, viewer: string, sender: string) {
  if (stored === "DEEZREMOVED|moderator" || stored.startsWith("DEEZREMOVED|moderator")) {
    return removalNotice("moderator", viewer, sender);
  }
  if (stored === "DEEZREMOVED" || stored === "Message removed" || stored.startsWith("DEEZREMOVED|")) {
    return removalNotice("self", viewer, sender);
  }
  return "";
}
