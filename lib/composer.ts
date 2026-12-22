import { mountAnimatedEmoji } from "@/components/Emoji";
import { ADMIN_CROWN_PATH, isAdminUsername } from "@/components/AdminBadge";
import { openLeaveSite } from "@/components/LeaveSite";
import { openPayDialog } from "@/components/PaySomeone";
import { matchEmoticon } from "@/lib/emoticons";
import { findTypedTokens, typedLinkClass, type WebLinkMatch } from "@/lib/webLinks";

// Rich chat composers are contentEditable boxes where every emoji is an <img data-emoji>,
// so what you type looks exactly like the emoji that gets sent.

const isEmojiGrapheme = (segment: string) => /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}{2})/u.test(segment);

function placeCaretAfter(node: Node) {
  const selection = window.getSelection();
  if (!selection) return;
  const range = document.createRange();
  range.setStartAfter(node);
  range.collapse(true);
  selection.removeAllRanges();
  selection.addRange(range);
}

function mentionName(label: string) {
  return label.replace(/^\u2060?@/, "");
}

function payButton() {
  const button = document.createElement("span");
  button.setAttribute("aria-hidden", "true");
  button.className = "inline-flex h-[1.15em] w-[1.15em] shrink-0 items-center justify-center rounded-full border border-gray-300 bg-brand align-[-0.12em] text-[0.7em] font-bold leading-none text-gray-900 shadow-inner";
  button.textContent = "⇄";
  return button;
}

function adminCrown() {
  const crown = document.createElement("span");
  crown.contentEditable = "false";
  crown.setAttribute("aria-hidden", "true");
  crown.style.position = "relative";
  crown.style.display = "inline-block";
  crown.style.width = "1.05em";
  crown.style.height = "1.05em";
  crown.style.marginLeft = "0.2em";
  crown.style.verticalAlign = "-0.12em";
  crown.style.pointerEvents = "none";
  crown.innerHTML = `<svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="${ADMIN_CROWN_PATH}"/></svg>`;
  return crown;
}

function openTypedLink(token: WebLinkMatch) {
  if (token.kind === "mail") {
    window.location.href = token.href;
    return;
  }
  if (token.kind === "mention" || token.kind === "reply") return;
  if (token.path) {
    const pathOnly = token.path.split("?")[0].split("#")[0];
    if (pathOnly === window.location.pathname) {
      window.history.pushState(window.history.state, "", token.path);
      window.dispatchEvent(new CustomEvent("deez-forward-url", { detail: token.path }));
      return;
    }
    window.location.assign(token.path);
    return;
  }
  openLeaveSite(token.href);
}

function composerLinkChip(token: WebLinkMatch) {
  const reply = token.kind === "reply";
  const mention = token.kind === "mention" || reply;
  const host = document.createElement("span");
  host.dataset.label = token.label;
  host.dataset.kind = token.kind;
  host.contentEditable = "false";
  host.draggable = false;
  host.addEventListener("mousedown", (event) => event.preventDefault());
  if (mention) {
    const name = mentionName(token.label);
    host.className = "inline-flex items-center gap-0.5 align-middle";
    if (!reply) host.appendChild(payButton());
    const label = document.createElement("span");
    label.className = typedLinkClass;
    label.textContent = `@${name}`;
    host.appendChild(label);
    if (isAdminUsername(name)) host.appendChild(adminCrown());
    host.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (!reply) openPayDialog(name);
    });
    return host;
  }
  host.className = `inline cursor-pointer ${typedLinkClass}`;
  host.textContent = token.label;
  let opened = false;
  const go = (event: Event) => {
    event.preventDefault();
    event.stopPropagation();
    if (opened) return;
    opened = true;
    window.setTimeout(() => {
      opened = false;
    }, 0);
    openTypedLink(token);
  };
  host.addEventListener("pointerup", go);
  host.addEventListener("click", go);
  return host;
}

let segmenter: Intl.Segmenter | null = null;
const graphemes = (text: string) => {
  segmenter ??= new Intl.Segmenter(undefined, { granularity: "grapheme" });
  return Array.from(segmenter.segment(text), ({ segment }) => segment);
};

export function graphemeCount(text: string) {
  return graphemes(text).length;
}

// An opened thread shows this many characters at a time. Each Keep reading moves by the step and drops that many from the other end.
export const THREAD_TEXT_PAGE = 5000;
export const THREAD_TEXT_STEP = 2500;

export function threadTextEnd(total: number, start: number) {
  return Math.min(total, Math.max(0, start) + THREAD_TEXT_PAGE);
}

export function newerThreadStart(total: number, start: number, end: number) {
  const remaining = total - end;
  if (remaining <= 0) return start;
  return start + Math.min(THREAD_TEXT_STEP, remaining);
}

export function olderThreadStart(start: number) {
  if (start <= 0) return 0;
  return start - Math.min(THREAD_TEXT_STEP, start);
}

export function takeGraphemes(text: string, start: number, end?: number) {
  return graphemes(text).slice(start, end).join("");
}

export function clipGraphemes(text: string, max: number) {
  return takeGraphemes(text, 0, max);
}

// Drops anything past max graphemes and keeps the caret at the end of what remains.
export function capComposer(root: HTMLElement, max: number) {
  const text = readComposer(root);
  const parts = graphemes(text);
  if (parts.length <= max) return text;
  renderComposer(root, parts.slice(0, max).join(""));
  applyComposerLinks(root);
  return readComposer(root);
}

export function composerEmojiImage(emoji: string) {
  const host = document.createElement("span");
  host.dataset.emoji = emoji;
  host.contentEditable = "false";
  host.draggable = false;
  host.className = "pointer-events-none relative mx-[0.05em] inline-block h-6 w-6 select-none align-text-bottom";
  mountAnimatedEmoji(host, emoji);
  return host;
}

export function caretAtComposerStart(root: HTMLElement) {
  const selection = window.getSelection();
  if (!selection || !selection.rangeCount || !selection.isCollapsed || !selection.anchorNode || !root.contains(selection.anchorNode)) return false;
  const before = document.createRange();
  before.selectNodeContents(root);
  before.setEnd(selection.anchorNode, selection.anchorOffset);
  const head = before.cloneContents();
  const text = (head.textContent || "").replace(/[\u200b\u00a0]/g, "");
  return !text && !head.querySelector("[data-emoji], br");
}

export function renderComposer(root: HTMLElement, text: string) {
  root.replaceChildren();
  let buffer = "";
  const flush = () => {
    if (buffer) root.appendChild(document.createTextNode(buffer));
    buffer = "";
  };
  for (const segment of graphemes(text)) {
    if (isEmojiGrapheme(segment)) {
      flush();
      root.appendChild(composerEmojiImage(segment));
    } else if (segment === "\n") {
      flush();
      root.appendChild(document.createElement("br"));
    } else {
      buffer += segment;
    }
  }
  flush();
  const last = root.lastChild;
  if (document.activeElement !== root) return;
  if (last instanceof HTMLElement && last.dataset.emoji) {
    placeCaretAfter(last);
    return;
  }
  const range = document.createRange();
  range.selectNodeContents(root);
  range.collapse(false);
  const selection = window.getSelection();
  if (selection) {
    selection.removeAllRanges();
    selection.addRange(range);
  }
}

export function readComposer(root: HTMLElement) {
  let out = "";
  const walk = (node: Node) => {
    node.childNodes.forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE) {
        out += (child.textContent || "").replace(/\u00a0/g, " ");
        return;
      }
      if (!(child instanceof HTMLElement)) return;
      if (child.dataset.label) {
        out += child.dataset.label;
        return;
      }
      if (child.dataset.emoji) {
        out += child.dataset.emoji;
        return;
      }
      if (child.tagName === "BR") {
        out += "\n";
        return;
      }
      const block = child.tagName === "DIV" || child.tagName === "P";
      if (block && out && !out.endsWith("\n")) out += "\n";
      walk(child);
    });
  };
  walk(root);
  return out.replace(/\u200b/g, "");
}

// After a space, @Username, a website address, or an email becomes a link in the box.
export function applyComposerLinks(root: HTMLElement) {
  const selection = window.getSelection();
  const caretNode = selection && selection.isCollapsed && selection.anchorNode?.nodeType === Node.TEXT_NODE && root.contains(selection.anchorNode) ? (selection.anchorNode as Text) : null;
  const caretOffset = caretNode && selection ? selection.anchorOffset : -1;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  for (const node of nodes) {
    if (!node.parentNode || node.parentElement?.dataset.label) continue;
    const text = (node.textContent || "").replace(/\u00a0/g, " ");
    const tokens = findTypedTokens(text).filter((token) => token.end < text.length && /\s/.test(text[token.end]));
    if (!tokens.length) continue;
    const parts: Node[] = [];
    let cursor = 0;
    let caretPart: { node: Node; offset: number } | { after: Node } | null = null;
    const note = (piece: Text, from: number) => {
      if (caretNode === node && caretOffset >= from && caretOffset <= from + piece.data.length && !caretPart) {
        caretPart = { node: piece, offset: caretOffset - from };
      }
    };
    for (const token of tokens) {
      if (token.start > cursor) {
        const piece = document.createTextNode(text.slice(cursor, token.start));
        note(piece, cursor);
        parts.push(piece);
      }
      const chip = composerLinkChip(token);
      parts.push(chip);
      if (caretNode === node && caretOffset > token.start && caretOffset <= token.end + 1 && !caretPart) caretPart = { after: chip };
      cursor = token.end;
    }
    if (cursor < text.length) {
      const piece = document.createTextNode(text.slice(cursor));
      if (caretPart && "after" in caretPart && piece.data.length > 0 && /\s/.test(piece.data[0])) caretPart = { node: piece, offset: 1 };
      note(piece, cursor);
      parts.push(piece);
    }
    node.replaceWith(...parts);
    if (caretPart && selection) {
      const range = document.createRange();
      const target = caretPart as { node: Node; offset: number } | { after: Node };
      if ("after" in target) range.setStartAfter(target.after);
      else range.setStart(target.node, target.offset);
      range.collapse(true);
      selection.removeAllRanges();
      selection.addRange(range);
    }
  }
}

function labeledChip(node: Node | null) {
  return node instanceof HTMLElement && node.dataset.label ? node : null;
}

// One backspace removes a finished website, email, or @Username, including its Pay button.
export function backspaceComposerChip(root: HTMLElement) {
  const selection = window.getSelection();
  if (!selection || !selection.isCollapsed || !selection.rangeCount || !root.contains(selection.anchorNode)) return false;
  const container = selection.anchorNode;
  const offset = selection.anchorOffset;
  if (!container) return false;
  let chip: HTMLElement | null = null;
  let text: Text | null = null;
  if (container.nodeType === Node.TEXT_NODE) {
    text = container as Text;
    const before = text.data.slice(0, offset);
    if (before.length === 0) chip = labeledChip(text.previousSibling);
    else if (before.length === 1 && /\s/.test(before)) chip = labeledChip(text.previousSibling);
    if (!chip) return false;
    if (before.length === 1) {
      if (text.data.length <= 1) text.remove();
      else text.data = text.data.slice(1);
    }
  } else {
    chip = labeledChip(container.childNodes[offset - 1] || null);
    if (!chip) return false;
  }
  const anchor = chip.nextSibling;
  chip.remove();
  const range = document.createRange();
  if (text && text.parentNode) range.setStart(text, 0);
  else if (anchor) range.setStartBefore(anchor);
  else range.setStart(root, root.childNodes.length);
  range.collapse(true);
  selection.removeAllRanges();
  selection.addRange(range);
  return true;
}

// Plain text boxes have no chip. Backspace at the end of a website, email, or @Username still removes the whole token.
export function backspacePlainToken(value: string, cursor: number) {
  if (cursor <= 0) return null;
  const end = /\s$/.test(value.slice(0, cursor)) ? cursor - 1 : cursor;
  const hit = findTypedTokens(value).find((token) => token.end === end && token.kind !== "reply");
  if (!hit || (cursor !== hit.end && cursor !== hit.end + 1)) return null;
  if (cursor === hit.end + 1 && !/\s/.test(value[hit.end] || "")) return null;
  return { value: value.slice(0, hit.start) + value.slice(cursor), cursor: hit.start };
}

// Turns emojis typed from a phone or system emoji keyboard into the site's emoji images, keeping the caret in place.
export function imagifyComposerEmojis(root: HTMLElement) {
  const selection = window.getSelection();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  for (const node of nodes) {
    const text = node.textContent || "";
    if (!/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(text)) continue;
    const caret = selection && selection.isCollapsed && selection.anchorNode === node ? selection.anchorOffset : -1;
    const parts: Node[] = [];
    let caretAt: { node: Node; offset: number } | { after: Node } | null = null;
    let buffer = "";
    let index = 0;
    const flush = () => {
      if (!buffer) return;
      const piece = document.createTextNode(buffer);
      if (caret >= index - buffer.length && caret <= index && !caretAt) caretAt = { node: piece, offset: caret - (index - buffer.length) };
      parts.push(piece);
      buffer = "";
    };
    for (const segment of graphemes(text)) {
      if (isEmojiGrapheme(segment)) {
        flush();
        const img = composerEmojiImage(segment);
        parts.push(img);
        index += segment.length;
        if (caret === index && !caretAt) caretAt = { after: img };
      } else {
        buffer += segment;
        index += segment.length;
      }
    }
    flush();
    node.replaceWith(...parts);
    if (caretAt && selection) {
      const target = caretAt as { node: Node; offset: number } | { after: Node };
      if ("after" in target) {
        placeCaretAfter(target.after);
      } else {
        const range = document.createRange();
        range.setStart(target.node, target.offset);
        range.collapse(true);
        selection.removeAllRanges();
        selection.addRange(range);
      }
    }
  }
}

// Swaps a just-typed shortcut like ":)" before the caret for its emoji.
export function applyComposerEmoticon(root: HTMLElement): { img: HTMLElement; token: string } | null {
  const selection = window.getSelection();
  const node = selection?.anchorNode;
  if (!selection || !selection.isCollapsed || !node || node.nodeType !== Node.TEXT_NODE || !root.contains(node)) return null;
  const offset = selection.anchorOffset;
  const match = matchEmoticon((node.textContent || "").slice(0, offset).replace(/\u00a0/g, " "));
  if (!match) return null;
  const range = document.createRange();
  range.setStart(node, offset - match.token.length);
  range.setEnd(node, offset);
  range.deleteContents();
  const img = composerEmojiImage(match.emoji);
  range.insertNode(img);
  placeCaretAfter(img);
  return { img, token: match.token };
}

// Backspace straight after an auto-converted emoji turns it back into the typed text.
export function revertComposerEmoticon(root: HTMLElement, made: { img: HTMLElement; token: string }) {
  const selection = window.getSelection();
  const node = selection?.anchorNode;
  if (!selection || !selection.isCollapsed || !node || !root.contains(made.img)) return false;
  const offset = selection.anchorOffset;
  const caretAfterImage =
    (node === made.img.parentNode && node.childNodes[offset - 1] === made.img) ||
    (node.nodeType === Node.TEXT_NODE && offset === 0 && node.previousSibling === made.img);
  if (!caretAfterImage) return false;
  const text = document.createTextNode(made.token);
  made.img.replaceWith(text);
  const range = document.createRange();
  range.setStart(text, made.token.length);
  range.collapse(true);
  selection.removeAllRanges();
  selection.addRange(range);
  return true;
}

export function insertComposerEmoji(root: HTMLElement, emoji: string) {
  const img = composerEmojiImage(emoji);
  const selection = window.getSelection();
  if (document.activeElement !== root || !selection || !selection.rangeCount || !root.contains(selection.anchorNode)) {
    root.appendChild(img);
    return;
  }
  const range = selection.getRangeAt(0);
  range.deleteContents();
  range.insertNode(img);
  placeCaretAfter(img);
}
