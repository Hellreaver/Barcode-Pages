// Code 128 encoding and pixel layout, the web twin of Barcode.kt. Code 128 carries upper and
// lower case letters and digits, so a tote code such as "Z13334" scans back as exactly "Z13334".

/** Blank modules kept on each side. The Code 128 spec asks for at least 10. */
export const QUIET_MODULES = 10;

// Bar and space widths of symbol values 0-105, then the stop pattern (106).
const PATTERNS = [
  "212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312", "132212", "221213",
  "221312", "231212", "112232", "122132", "122231", "113222", "123122", "123221", "223211", "221132",
  "221231", "213212", "223112", "312131", "311222", "321122", "321221", "312212", "322112", "322211",
  "212123", "212321", "232121", "111323", "131123", "131321", "112313", "132113", "132311", "211313",
  "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121", "313121", "211331",
  "231131", "213113", "213311", "213131", "311123", "311321", "331121", "312113", "312311", "332111",
  "314111", "221411", "431111", "111224", "111422", "121124", "121421", "141122", "141221", "112214",
  "112412", "122114", "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111",
  "111242", "121142", "121241", "114212", "124112", "124211", "411212", "421112", "421211", "212141",
  "214121", "412121", "111143", "111341", "131141", "114113", "114311", "411113", "411311", "113141",
  "114131", "311141", "411131", "211412", "211214", "211232", "2331112",
];
const START_B = 104, START_C = 105, CODE_B = 100, CODE_C = 99, STOP = 106;

export function isEncodable(text) {
  if (!text) return false;
  for (const ch of text) {
    const c = ch.codePointAt(0);
    if (c < 32 || c > 126) return false;
  }
  return true;
}

const isDigit = (s, i) => s.charCodeAt(i) >= 48 && s.charCodeAt(i) <= 57;

/**
 * Symbol values, start to check digit, using code sets B and C with the fewest symbols
 * (the same goal as ZXing's CODE128_COMPACT, which gives the widest bars). Every printable
 * ASCII character is in set B, so set A is never needed.
 */
function symbols(text) {
  const n = text.length;
  // best[i][set]: fewest symbols to encode text[i..] when set (0 = B, 1 = C) is active at i.
  const best = Array.from({ length: n + 1 }, () => [0, 0]);
  const step = Array.from({ length: n + 1 }, () => [null, null]);
  for (let i = n - 1; i >= 0; i--) {
    for (const set of [0, 1]) {
      const options = [];
      // Stay in B for one character, or switch to B first.
      options.push({ cost: (set === 0 ? 1 : 2) + best[i + 1][0], next: i + 1, to: 0 });
      // Two digits as one set C symbol.
      if (i + 1 < n && isDigit(text, i) && isDigit(text, i + 1)) {
        options.push({ cost: (set === 1 ? 1 : 2) + best[i + 2][1], next: i + 2, to: 1 });
      }
      const pick = options.reduce((a, b) => (b.cost < a.cost ? b : a));
      best[i][set] = pick.cost;
      step[i][set] = pick;
    }
  }
  // Choosing the start code counts like a switch that is already paid for.
  const startC = n >= 2 && isDigit(text, 0) && isDigit(text, 1) && best[0][1] < best[0][0];
  let set = startC ? 1 : 0;
  const out = [startC ? START_C : START_B];
  let i = 0;
  while (i < n) {
    const s = step[i][set];
    if (s.to !== set) out.push(s.to === 1 ? CODE_C : CODE_B);
    out.push(s.to === 1 ? Number(text.slice(i, i + 2)) : text.charCodeAt(i) - 32);
    set = s.to;
    i = s.next;
  }
  let sum = out[0];
  for (let k = 1; k < out.length; k++) sum += out[k] * k;
  out.push(sum % 103);
  return out;
}

/** One entry per module, true = black bar. Null when the text can't be encoded. */
export function modules(text) {
  if (!isEncodable(text)) return null;
  const out = [];
  for (const value of [...symbols(text), STOP]) {
    let black = true;
    for (const w of PATTERNS[value]) {
      for (let k = 0; k < Number(w); k++) out.push(black);
      black = !black;
    }
  }
  return out;
}

/**
 * Whole-pixel module width, so every bar lands on device pixels with no blurred edges.
 * left is the pixel offset of the first module.
 */
export function layout(widthPx, moduleCount) {
  const modulePx = Math.max(1, Math.floor(widthPx / (moduleCount + 2 * QUIET_MODULES)));
  return { modulePx, left: Math.floor((widthPx - modulePx * moduleCount) / 2) };
}

/** Runs of black modules as [start, endExclusive) module index pairs. */
export function bars(mods) {
  const out = [];
  let i = 0;
  while (i < mods.length) {
    if (mods[i]) {
      const start = i;
      while (i < mods.length && mods[i]) i++;
      out.push([start, i]);
    } else {
      i++;
    }
  }
  return out;
}
