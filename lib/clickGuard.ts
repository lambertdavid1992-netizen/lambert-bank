// The click that closes a menu, or a click inside Donate / Forward, must not also open comment reactions.
let armedReactionClick = false;

let openMenu: { id: number; close: () => void } | null = null;
let nextMenuId = 0;

/** One id space for every 3-dot menu, so opening one can close the other. */
export function takeMenuId() {
  nextMenuId += 1;
  return nextMenuId;
}

// A name, link, or pay control pressed while a 3-dot menu is open. The click after that press
// often lands on the comment instead of the control, so the action runs on the press and the click is claimed.
let claimedUntil = 0;
let claimedBlock: ((click: Event) => void) | null = null;
let claimedTimer = 0;

function clearClaimedClick() {
  claimedUntil = 0;
  if (claimedBlock) {
    document.removeEventListener("click", claimedBlock, true);
    claimedBlock = null;
  }
  window.clearTimeout(claimedTimer);
}

/** True when this click belongs to a control that already ran because a 3-dot menu was open. */
export function controlClickClaimed() {
  return Date.now() < claimedUntil;
}

/**
 * Closes an open 3-dot menu and, when one was open, runs the control's action on this press.
 * The following click is stopped so a comment does not also open its reaction bar.
 */
export function pressControlAction(action: () => void) {
  const menuWasOpen = openMenu !== null;
  closeOpenActionMenu();
  if (!menuWasOpen) return;
  clearClaimedClick();
  claimedUntil = Date.now() + 700;
  armReactionClickBlock();
  const block = (click: Event) => {
    click.preventDefault();
    click.stopPropagation();
    releaseReactionClickBlock();
    if (claimedBlock) {
      document.removeEventListener("click", claimedBlock, true);
      claimedBlock = null;
    }
    window.setTimeout(() => {
      claimedUntil = 0;
    }, 0);
  };
  claimedBlock = block;
  document.addEventListener("click", block, true);
  claimedTimer = window.setTimeout(() => {
    clearClaimedClick();
    claimedUntil = 0;
    releaseReactionClickBlock();
  }, 700);
  action();
}

/** Puts the page at the top. Later jumps win over a dialog restoring an old scroll position. */
export function pinPageTop() {
  const jump = () => {
    window.scrollTo(0, 0);
    const scroller = document.scrollingElement;
    if (scroller && scroller.scrollTop !== 0) scroller.scrollTop = 0;
  };
  jump();
  requestAnimationFrame(jump);
  window.setTimeout(jump, 0);
  window.setTimeout(jump, 80);
  window.setTimeout(jump, 240);
}

/** Closes whichever 3-dot menu is open, so a name, photo, or other menu can take this click. */
export function closeOpenActionMenu() {
  if (!openMenu) return;
  const previous = openMenu;
  openMenu = null;
  previous.close();
}

export function closeOtherActionMenus(exceptId: number) {
  if (!openMenu || openMenu.id === exceptId) return;
  const previous = openMenu;
  openMenu = null;
  previous.close();
}

export function registerOpenMenu(id: number, close: () => void) {
  if (openMenu && openMenu.id !== id) {
    const previous = openMenu;
    openMenu = { id, close };
    previous.close();
  } else {
    openMenu = { id, close };
  }
}

export function unregisterOpenMenu(id: number) {
  if (openMenu?.id === id) openMenu = null;
}

export function armReactionClickBlock() {
  armedReactionClick = true;
}

export function takeReactionClickBlock() {
  if (!armedReactionClick) return false;
  armedReactionClick = false;
  return true;
}

export function releaseReactionClickBlock() {
  armedReactionClick = false;
}

// The press that closes a reaction bar is followed by a click on the same message.
// That click must not open the bar again.
let swallowReactionToggle = false;

if (typeof document !== "undefined") {
  document.addEventListener(
    "click",
    () => {
      window.setTimeout(() => {
        swallowReactionToggle = false;
      }, 0);
    },
    true
  );
}

export function armReactionToggle() {
  swallowReactionToggle = true;
}

export function takeReactionToggle() {
  if (!swallowReactionToggle) return false;
  swallowReactionToggle = false;
  return true;
}
