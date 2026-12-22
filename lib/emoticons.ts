// Typed shortcuts that turn into emojis as soon as the last character is typed.
// A shortcut only converts at the start of the message or after a space, so URLs and times like "10:30" are left alone.
// No shortcut may start with another whole shortcut (e.g. ":o)" would never be reached because ":o" converts first).
export const EMOTICONS: Record<string, string> = {
  // Smiles
  ":)": "🙂",
  ":-)": "🙂",
  ":]": "🙂",
  "=)": "🙂",
  "=]": "🙂",
  ":^)": "🙂",
  "(:": "🙂",
  ":D": "😃",
  ":-D": "😃",
  "=D": "😃",
  ";D": "😁",
  "^o^": "😄",
  "xD": "😆",
  "XD": "😆",
  "xd": "😆",
  "x-D": "😆",
  ":'D": "😂",
  ":')": "🥲",
  "^_^": "😊",
  "^^": "😊",
  "^.^": "😊",
  ":3": "😺",
  "*_*": "🤩",
  "$_$": "🤑",

  // Winks and tongues
  ";)": "😉",
  ";-)": "😉",
  ":P": "😛",
  ":p": "😛",
  ":-P": "😛",
  ":-p": "😛",
  "=P": "😛",
  ";P": "😜",
  ";p": "😜",
  "xP": "😝",
  "XP": "😝",

  // Sad, crying, angry
  ":(": "🙁",
  ":-(": "🙁",
  ":[": "🙁",
  "=(": "🙁",
  "=[": "🙁",
  ":'(": "😢",
  ":'-(": "😢",
  ";(": "😢",
  ":,(": "😭",
  "T_T": "😭",
  "T.T": "😭",
  ";_;": "😭",
  "u_u": "😔",
  ">:(": "😠",
  ">:-(": "😠",
  ":@": "😡",
  ">_<": "😣",
  ">.<": "😣",
  "D:": "😧",

  // Surprise and confusion
  ":O": "😮",
  ":o": "😮",
  ":-O": "😮",
  ":-o": "😮",
  ":0": "😮",
  "o.O": "🤨",
  "O.o": "🤨",
  "o_O": "🤨",
  "O_o": "🤨",
  ":/": "😕",
  ":-/": "😕",
  ":\\": "😕",
  ":S": "😖",
  ":s": "😖",
  ":$": "😳",
  "x_x": "😵",
  "X_X": "😵",

  // Neutral and unimpressed
  ":|": "😐",
  ":-|": "😐",
  "-_-": "😑",
  "=_=": "😒",
  ":X": "🤐",
  ":x": "🤐",
  ":-X": "🤐",

  // Characters
  "O:)": "😇",
  "O:-)": "😇",
  "0:)": "😇",
  ">:)": "😈",
  ">:-)": "😈",
  "3:)": "😈",
  "B-)": "😎",
  "8-)": "🤓",

  // Love and kisses
  "<3": "❤️",
  "</3": "💔",
  ":*": "😘",
  ":-*": "😘",
  ";*": "😘",

  // Gestures
  "(y)": "👍",
  "(Y)": "👍",
  "(n)": "👎",
  "(N)": "👎",
  "\\o/": "🙌",
  "o/": "👋",
};

const TOKENS = Object.keys(EMOTICONS).sort((a, b) => b.length - a.length);

export function matchEmoticon(textBeforeCaret: string): { token: string; emoji: string } | null {
  for (const token of TOKENS) {
    if (!textBeforeCaret.endsWith(token)) continue;
    const before = textBeforeCaret.slice(0, -token.length);
    if (before && !/\s$/.test(before)) continue;
    return { token, emoji: EMOTICONS[token] };
  }
  return null;
}
