/** Nest replies under a comment. `depth` 1 is a reply. `depth` 2 also keeps a reply to that reply. */
export function nestByParent<T extends { id: string; parent_id?: string | null; created_at: string }>(rows: T[], depth = 1): Array<T & { replies: T[] }> {
  const byTime = (a: T, b: T) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
  const childrenOf = (parentId: string | null, level: number): Array<T & { replies: T[] }> =>
    rows
      .filter((row) => (row.parent_id || null) === parentId)
      .sort(byTime)
      .map((row) => ({
        ...row,
        replies: level < depth ? childrenOf(row.id, level + 1) : [],
      }));
  return childrenOf(null, 0);
}

export function countComments<T extends { replies?: T[] }>(comments: T[]): number {
  return comments.reduce((sum, comment) => sum + 1 + countComments(comment.replies || []), 0);
}

export function findInComments<T extends { id: string; replies?: T[] }>(comments: T[], id: string): T | undefined {
  for (const comment of comments) {
    if (comment.id === id) return comment;
    const nested = comment.replies ? findInComments(comment.replies, id) : undefined;
    if (nested) return nested;
  }
  return undefined;
}

export function mapCommentTree<T extends { id: string; replies?: T[] }>(comments: T[], id: string, change: (item: T) => T): T[] {
  return comments.map((comment) => {
    if (comment.id === id) return change(comment);
    if (!comment.replies?.length) return comment;
    const replies = mapCommentTree(comment.replies, id, change);
    if (replies.every((reply, index) => reply === comment.replies?.[index])) return comment;
    return { ...comment, replies };
  });
}
