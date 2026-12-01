// The owner's off switch, the web twin of KillSwitch.kt. The page reads status.json from the
// repo's main branch: "enabled": false locks every copy at its next check, and a copy that
// hasn't read the file for 7 days locks itself until it can.

export const STATUS_URL = "https://raw.githubusercontent.com/Hellreaver/Barcode-Pages/main/status.json";
export const MAX_SILENCE_MS = 7 * 24 * 60 * 60 * 1000;
/** A phone clock this far behind the last check counts as rolled back. */
export const CLOCK_SLACK_MS = 24 * 60 * 60 * 1000;
/** Checks at most this often while a good answer is on hand. */
export const CHECK_EVERY_MS = 60 * 60 * 1000;

/**
 * Null when the text isn't a JSON object, which counts as no answer. Like Android's reader,
 * true and false are accepted in any case ("False" turns the page off).
 */
export function parse(json) {
  try {
    const o = JSON.parse(json.replace(/("enabled"\s*:\s*)(true|false)\b/gi, (m, key, b) => key + b.toLowerCase()));
    if (o === null || typeof o !== "object" || Array.isArray(o)) return null;
    let enabled = true;
    if (typeof o.enabled === "boolean") enabled = o.enabled;
    else if (typeof o.enabled === "string" && /^(true|false)$/i.test(o.enabled)) enabled = o.enabled.toLowerCase() === "true";
    const message = typeof o.message === "string" ? o.message.trim() : "";
    return { enabled, message };
  } catch {
    return null;
  }
}

/** { kind: "open" } | { kind: "off", message } | { kind: "nocontact" } */
export function lockFor(state, now) {
  if (state.answer && !state.answer.enabled) return { kind: "off", message: state.answer.message };
  const since = state.lastOk ?? state.firstSeen;
  if (now < since - CLOCK_SLACK_MS) return { kind: "nocontact" };
  if (now - since > MAX_SILENCE_MS) return { kind: "nocontact" };
  return { kind: "open" };
}

/** Folds a check's result into the stored state. A failed check (null) changes nothing. */
export function afterCheck(state, answer, now) {
  return answer ? { ...state, lastOk: now, answer } : state;
}

export async function fetchStatus() {
  try {
    const res = await fetch(`${STATUS_URL}?t=${Math.floor(Date.now() / 60000)}`, { cache: "no-store" });
    if (!res.ok) return null;
    return parse(await res.text());
  } catch {
    return null;
  }
}

const KEY = "barcode-pages-switch";

/**
 * Kept in localStorage so the 7-day clock survives closing the tab. When storage is blocked
 * (some private windows) every visit starts a fresh clock, so the page stays usable.
 */
export function loadState(now = Date.now()) {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(KEY)); } catch { /* blocked or empty */ }
  const state = {
    firstSeen: typeof saved?.firstSeen === "number" ? saved.firstSeen : now,
    lastOk: typeof saved?.lastOk === "number" ? saved.lastOk : null,
    answer: saved?.answer && typeof saved.answer.enabled === "boolean" ? saved.answer : null,
  };
  if (!saved) saveState(state);
  return state;
}

export function saveState(state) {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* blocked */ }
}
