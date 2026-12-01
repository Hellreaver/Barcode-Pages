// Barcode-Pages on the web: the tote list, barcode cards and share screen of the Android app.
// Nothing leaves the phone. The list lives in sessionStorage, so a reload or the browser
// dropping the tab in the background brings it back, and closing the tab clears it.
import { ToteStore, labelCase, labelOf } from "./store.js";
import { isEncodable, modules, layout, bars } from "./code128.js";
import * as killSwitch from "./killswitch.js";

export const VERSION = "v0.2";
const SITE_URL = "https://barcode-pages-cm7.pages.dev/";
const LIST_KEY = "barcode-pages-list";

const $ = (id) => document.getElementById(id);

function loadList() {
  try { return JSON.parse(sessionStorage.getItem(LIST_KEY)); } catch { return null; }
}
function saveList(snapshot) {
  try { sessionStorage.setItem(LIST_KEY, JSON.stringify(snapshot)); } catch { /* blocked */ }
}

const store = new ToteStore(loadList(), (snapshot) => {
  saveList(snapshot);
  render();
});

// ---- Screens and the Back button ------------------------------------------------------------

let shown = null;
let lock = { kind: "open" };

/** Opens a screen from the list. A history entry makes the phone's Back return to the list. */
function go(screen) {
  if (screen !== "entry" && store.screen === "entry") history.pushState({ screen }, "");
  store.show(screen);
}
function back() {
  if (history.state?.screen) history.back(); else store.show("entry");
}
window.addEventListener("popstate", () => {
  if (store.screen !== "entry") store.show("entry");
});
document.querySelectorAll("[data-back]").forEach((b) => b.addEventListener("click", back));

function render() {
  const screen = lock.kind === "open" ? store.screen : "locked";
  if (screen !== shown) {
    for (const id of ["entry", "barcodes", "share", "locked"]) $(id).hidden = id !== screen;
    if (shown === "barcodes") releaseWakeLock();
    if (screen === "barcodes") { buildCards(); holdWakeLock(); }
    shown = screen;
    window.scrollTo(0, 0);
  }
  if (screen === "entry") renderEntry();
  if (screen === "barcodes") renderCards();
  if (screen === "locked") renderLocked();
}

// ---- Entry screen ---------------------------------------------------------------------------

const rows = new Map(); // tote id -> { li, input, shownText, num, chips, remove }
let focusedId = null;

function makeRow(tote) {
  const li = document.createElement("li");
  li.className = "tote stripe";
  li.innerHTML = `
    <div class="tote-row">
      <span class="num"></span>
      <div class="field">
        <span class="shown" aria-hidden="true"></span>
        <input type="text" inputmode="text" autocomplete="off" autocorrect="off" autocapitalize="characters"
               spellcheck="false" enterkeyhint="next">
      </div>
      <button type="button" class="remove" hidden>&times;</button>
    </div>
    <div class="tote-chips" hidden><span class="chip"></span></div>`;
  const row = {
    li,
    input: li.querySelector("input"),
    shownText: li.querySelector(".shown"),
    num: li.querySelector(".num"),
    chips: li.querySelector(".tote-chips"),
    chip: li.querySelector(".chip"),
    remove: li.querySelector(".remove"),
  };
  const id = tote.id;
  const syncScroll = () => { row.shownText.style.transform = `translateX(${-row.input.scrollLeft}px)`; };

  row.input.addEventListener("input", () => {
    const next = store.edit(id, row.input.value);
    syncScroll();
    if (next != null) focusRow(next);
  });
  // A pasted list keeps its line breaks, which a one-line field would drop on its own.
  row.input.addEventListener("paste", (e) => {
    const text = e.clipboardData?.getData("text");
    if (!text || !/[\r\n,;]/.test(text)) return;
    e.preventDefault();
    const v = row.input.value;
    const raw = v.slice(0, row.input.selectionStart) + text + v.slice(row.input.selectionEnd);
    const next = store.edit(id, raw);
    if (next != null) focusRow(next);
  });
  row.input.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const index = store.totes.findIndex((t) => t.id === id);
    const next = store.totes[index + 1];
    if (next) focusRow(next.id); else row.input.blur();
  });
  row.input.addEventListener("scroll", syncScroll);
  row.input.addEventListener("keyup", syncScroll);
  row.input.addEventListener("focus", () => { focusedId = id; renderEntry(); });
  row.input.addEventListener("blur", () => {
    if (focusedId === id) focusedId = null;
    store.pruneBlanks();
    renderEntry();
  });
  row.remove.addEventListener("click", () => store.remove(id));
  return row;
}

function focusRow(id) {
  // Rows are drawn as the list changes, so the row is normally there already. Focusing at once
  // matters: letters typed right after Enter must land in the next box.
  const row = rows.get(id);
  if (row) row.input.focus(); else requestAnimationFrame(() => rows.get(id)?.input.focus());
}

function renderEntry() {
  const list = $("totes");
  const live = new Set(store.totes.map((t) => t.id));
  for (const [id, row] of rows) {
    if (!live.has(id)) { row.li.remove(); rows.delete(id); }
  }
  store.totes.forEach((tote, index) => {
    let row = rows.get(tote.id);
    if (!row) { row = makeRow(tote); rows.set(tote.id, row); }
    // Moving a focused node would drop the keyboard, so only nodes out of place move.
    if (list.children[index] !== row.li) list.insertBefore(row.li, list.children[index] ?? null);

    const label = labelOf(tote);
    const filled = label !== "";
    const encodable = !filled || isEncodable(label);
    const duplicate = store.isDuplicate(tote);
    const isLast = index === store.totes.length - 1;
    if (row.input.value !== tote.text) row.input.value = tote.text;
    row.shownText.textContent = labelCase(tote.text);
    row.num.textContent = String(index + 1);
    row.input.placeholder = isLast && index === 0 ? "Tote or trip code, e.g. Z13334" : "Next tote";
    row.input.setAttribute("aria-label", `Tote ${index + 1}`);
    row.remove.hidden = !filled;
    row.remove.setAttribute("aria-label", `Remove tote ${index + 1}`);
    row.li.classList.toggle("filled", filled);
    row.li.classList.toggle("focused", focusedId === tote.id);
    row.li.classList.toggle("duplicate", encodable && duplicate);
    row.li.classList.toggle("bad", !encodable);
    row.chips.hidden = encodable && !duplicate;
    row.chip.className = `chip ${encodable ? "warn" : "bad"}`;
    row.chip.textContent = encodable ? "Listed twice" : "Only plain letters, digits & symbols";
  });

  // Stays up while the first code is typed, then goes once the list has moved past it.
  const filled = store.filled;
  $("example").hidden = !(filled.length === 0 || (filled.length === 1 && focusedId === filled[0].id));

  const count = filled.length;
  $("clear").disabled = count === 0;
  $("next").disabled = count === 0;
  $("next").textContent = count === 0 ? "Next ›" : count === 1 ? "Next › 1 barcode" : `Next › ${count} barcodes`;
}

let confirmTimer = null;
$("clear").addEventListener("click", () => {
  const button = $("clear");
  if (confirmTimer) {
    clearTimeout(confirmTimer);
    confirmTimer = null;
    button.textContent = "Clear all";
    store.clearAll();
    focusRow(store.totes[store.totes.length - 1].id);
  } else {
    button.textContent = "Tap again";
    confirmTimer = setTimeout(() => { confirmTimer = null; button.textContent = "Clear all"; }, 3000);
  }
});
$("next").addEventListener("click", () => {
  document.activeElement?.blur();
  if (store.filled.length === 0) return;
  store.pruneBlanks();
  go("barcodes");
});
$("open-share").addEventListener("click", () => go("share"));

$("trip-toggle").addEventListener("click", () => {
  const open = $("trip-example").hidden;
  $("trip-example").hidden = !open;
  $("trip-toggle").setAttribute("aria-expanded", String(open));
  $("trip-toggle").querySelector(".trip-toggle-state").textContent = open ? "Hide ▴" : "Show ▾";
});

// ---- Barcode screen -------------------------------------------------------------------------

const cards = new Map(); // tote id -> { card, canvas, label, chip, button, text }

function buildCards() {
  const box = $("cards");
  box.replaceChildren();
  cards.clear();
  const totes = store.filled;
  totes.forEach((tote, index) => {
    const card = document.createElement("article");
    card.className = "bc-card stripe";
    card.innerHTML = `
      <div class="bc-head"><span class="bc-pos"></span><span class="chip ok" hidden>SCANNED</span></div>
      <div class="bc-label"></div>
      <canvas class="bc-plate" role="img"></canvas>
      <button type="button" class="btn"></button>`;
    const entry = {
      card,
      text: labelOf(tote),
      canvas: card.querySelector("canvas"),
      label: card.querySelector(".bc-label"),
      chip: card.querySelector(".chip"),
      button: card.querySelector("button"),
    };
    card.querySelector(".bc-pos").textContent = `${index + 1} / ${totes.length}`;
    entry.label.textContent = entry.text;
    entry.canvas.setAttribute("aria-label", `Code 128 barcode for ${entry.text}`);
    entry.button.addEventListener("click", () => store.toggleScanned(tote.id));
    box.append(card);
    cards.set(tote.id, entry);
  });
  requestAnimationFrame(drawAll);
}

function renderCards() {
  const totes = store.filled;
  const done = totes.filter((t) => store.scanned.has(t.id)).length;
  $("scan-count").textContent = `${done} of ${totes.length} marked scanned`;
  $("tote-count").textContent = totes.length === 1 ? "1 tote" : `${totes.length} totes`;
  $("progress").style.width = totes.length ? `${(100 * done) / totes.length}%` : "0";
  $("end-note").textContent = `End of list · ${totes.length} ${totes.length === 1 ? "tote" : "totes"}`;
  for (const tote of totes) {
    const entry = cards.get(tote.id);
    if (!entry) continue;
    const scanned = store.scanned.has(tote.id);
    entry.card.classList.toggle("scanned", scanned);
    entry.chip.hidden = !scanned;
    entry.button.className = `btn ${scanned ? "soft" : "plain"}`;
    entry.button.textContent = scanned ? "✓ Scanned · tap to undo" : "Mark scanned";
  }
}

/** Shrinks the big label text until it fits on one line, 46px down to 18px. */
function fitLabel(el) {
  let size = 46;
  el.style.fontSize = `${size}px`;
  while (size > 18 && el.scrollWidth > el.clientWidth) {
    size -= 2;
    el.style.fontSize = `${size}px`;
  }
}

/** White plate with whole-pixel bars and a 10-module quiet zone on each side. */
function drawBarcode(canvas, text) {
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  const width = Math.round(rect.width * dpr);
  const height = Math.round(rect.height * dpr);
  if (width === 0) return;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  const mods = modules(text);
  if (!mods) return;
  const { modulePx, left } = layout(width, mods.length);
  const inset = Math.floor(12 * dpr);
  ctx.fillStyle = "#000";
  for (const [start, end] of bars(mods)) {
    ctx.fillRect(left + start * modulePx, inset, (end - start) * modulePx, height - 2 * inset);
  }
}

function drawAll() {
  for (const entry of cards.values()) {
    fitLabel(entry.label);
    drawBarcode(entry.canvas, entry.text);
  }
}

let lastWidth = window.innerWidth;
window.addEventListener("resize", () => {
  if (shown !== "barcodes" || window.innerWidth === lastWidth) return;
  lastWidth = window.innerWidth;
  requestAnimationFrame(drawAll);
});
// The fonts arrive after the first draw on a cold load; the label sizes depend on them.
document.fonts?.ready.then(() => { if (shown === "barcodes") drawAll(); });

// Keeps the screen on while barcodes are showing, so the scanner reads them. A web page can't
// raise the brightness, so the screen says to.
let wakeLock = null;
async function holdWakeLock() {
  try {
    if ("wakeLock" in navigator && document.visibilityState === "visible") {
      wakeLock = await navigator.wakeLock.request("screen");
      wakeLock.addEventListener("release", () => { wakeLock = null; });
    }
  } catch { /* refused, for example on battery saver */ }
}
function releaseWakeLock() {
  wakeLock?.release().catch(() => {});
  wakeLock = null;
}
document.addEventListener("visibilitychange", () => {
  // The browser drops the lock when the tab is hidden; take it again on return.
  if (document.visibilityState === "visible" && shown === "barcodes" && !wakeLock) holdWakeLock();
});

// ---- Share screen ---------------------------------------------------------------------------

$("share-version").textContent = `Barcode-Pages web ${VERSION}`;
$("send-link").addEventListener("click", async () => {
  const button = $("send-link");
  if (navigator.share) {
    try { await navigator.share({ title: "Barcode-Pages", url: SITE_URL }); } catch { /* closed */ }
    return;
  }
  try {
    await navigator.clipboard.writeText(SITE_URL);
    button.textContent = "Link copied";
  } catch {
    button.textContent = SITE_URL;
  }
  setTimeout(() => { button.textContent = "Send link"; }, 3000);
});

let installPrompt = null;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  installPrompt = e;
  $("install").hidden = false;
  $("install-hint").textContent = "After the first visit it opens without a connection.";
});
$("install").addEventListener("click", async () => {
  if (!installPrompt) return;
  installPrompt.prompt();
  await installPrompt.userChoice.catch(() => {});
  installPrompt = null;
  $("install").hidden = true;
});

// ---- Off switch -----------------------------------------------------------------------------

let switchState = killSwitch.loadState();
lock = killSwitch.lockFor(switchState, Date.now());

function renderLocked() {
  if (lock.kind === "off") {
    $("locked-title").textContent = "Turned off";
    $("locked-body").textContent = lock.message || "The owner has turned this page off for now.";
  } else {
    $("locked-title").textContent = "Can't reach GitHub";
    $("locked-body").textContent = "This page checks in with GitHub at least once a week, and it hasn't " +
      "been able to for over 7 days. Connect to the internet and tap Check again.";
  }
}

async function checkSwitch(force = false) {
  const now = Date.now();
  if (!force && switchState.lastOk && now - switchState.lastOk < killSwitch.CHECK_EVERY_MS &&
      switchState.answer?.enabled !== false) return;
  const answer = await killSwitch.fetchStatus();
  switchState = killSwitch.afterCheck(switchState, answer, Date.now());
  killSwitch.saveState(switchState);
  lock = killSwitch.lockFor(switchState, Date.now());
  render();
}

$("retry").addEventListener("click", async () => {
  const button = $("retry");
  button.disabled = true;
  button.textContent = "Checking…";
  await checkSwitch(true);
  button.disabled = false;
  button.textContent = "Check again";
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") checkSwitch();
});

// ---- Start ----------------------------------------------------------------------------------

// A reload on the barcodes or share screen keeps Back working.
if (store.screen !== "entry" && !history.state?.screen) {
  history.replaceState(null, "");
  history.pushState({ screen: store.screen }, "");
}
render();
if (store.screen === "entry" && store.filled.length === 0) focusRow(store.totes[store.totes.length - 1].id);
checkSwitch();

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
