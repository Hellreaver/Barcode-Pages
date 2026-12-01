// The tote list, which totes are marked scanned, and which screen is open: the web twin of
// ToteStore.kt. The list always ends with one blank row; typing into it adds the next blank row.

/**
 * Puts a typed code in the case its store label uses, one letter at a time so the length
 * never changes.
 *
 * - Trip labels start with TL and carry a lowercase trip id: "TL0a1b-2". Code 128 keeps case,
 *   so the id has to stay lowercase even when it was typed in capitals.
 * - Everything else, tote codes such as "Z13334" included, is capitals.
 */
export function labelCase(s) {
  const trip = s.length >= 2 && s[0].toUpperCase() === "T" && s[1].toUpperCase() === "L";
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const c = trip && i >= 2 ? s[i].toLowerCase() : s[i].toUpperCase();
    // A letter whose case change is longer ("ß" -> "SS") stays as typed, keeping offsets 1:1.
    out += c.length === s[i].length ? c : s[i];
  }
  return out;
}

/** Spaces at either end are dropped; a space inside stays ("DISPENSE 25" is one code). */
export const labelOf = (tote) => labelCase(tote.text).trim();

// Not spaces: codes like "DISPENSE 25" carry one, and Code 128 holds it.
const SEPARATORS = /[\r\n,;]+/;

export class ToteStore {
  /** restore: { labels, scanned, screen } from the same tab, or null for a fresh start. */
  constructor(restore = null, onChange = () => {}) {
    this.onChange = onChange;
    this.nextId = 1;
    this.totes = [];
    this.scanned = new Set();
    this.screen = "entry";
    if (restore && Array.isArray(restore.labels)) {
      this.totes = restore.labels.map((text) => ({ id: this.nextId++, text: String(text) }));
      this.totes.forEach((t, i) => { if (restore.scanned?.[i]) this.scanned.add(t.id); });
      const screen = ["entry", "barcodes", "share"].includes(restore.screen) ? restore.screen : "entry";
      this.screen = screen === "barcodes" && this.filled.length === 0 ? "entry" : screen;
    }
    this.ensureTrailingBlank();
  }

  /** Totes with a label, in list order. These get barcodes. */
  get filled() {
    return this.totes.filter((t) => labelOf(t) !== "");
  }

  /**
   * Sets a row's text. Commas, semicolons and line breaks split the text into several totes,
   * so a pasted list fills several rows at once. The typed text is stored as is.
   * Returns the id of the row that should take focus next, or null to leave focus alone.
   */
  edit(id, raw) {
    const index = this.totes.findIndex((t) => t.id === id);
    if (index < 0) return null;
    const hasSeparator = SEPARATORS.test(raw);
    const parts = hasSeparator ? raw.split(SEPARATORS).filter((p) => p !== "") : [raw];
    const first = parts[0] ?? "";
    const added = parts.slice(1).map((text) => ({ id: this.nextId++, text }));

    if (labelOf(this.totes[index]) !== labelCase(first).trim()) this.scanned.delete(id);
    const list = this.totes.slice();
    list[index] = { id, text: first };
    list.splice(index + 1, 0, ...added);
    this.totes = list;
    this.ensureTrailingBlank();
    this.changed();

    if (!hasSeparator) return null;
    const lastTouched = added.length ? added[added.length - 1].id : id;
    return this.totes[this.totes.findIndex((t) => t.id === lastTouched) + 1]?.id ?? null;
  }

  remove(id) {
    this.totes = this.totes.filter((t) => t.id !== id);
    this.scanned.delete(id);
    this.ensureTrailingBlank();
    this.changed();
  }

  /** Drops blank rows other than the last one. */
  pruneBlanks() {
    const last = this.totes[this.totes.length - 1]?.id;
    const pruned = this.totes.filter((t) => labelOf(t) !== "" || t.id === last);
    if (pruned.length !== this.totes.length) {
      this.totes = pruned;
      this.changed();
    }
  }

  clearAll() {
    this.totes = [];
    this.scanned = new Set();
    this.screen = "entry";
    this.ensureTrailingBlank();
    this.changed();
  }

  toggleScanned(id) {
    if (this.scanned.has(id)) this.scanned.delete(id); else this.scanned.add(id);
    this.changed();
  }

  showBarcodes() {
    if (this.filled.length === 0) return;
    this.pruneBlanks();
    this.show("barcodes");
  }

  show(screen) {
    this.screen = screen;
    this.changed();
  }

  isDuplicate(tote) {
    const label = labelOf(tote);
    return label !== "" && this.totes.filter((t) => labelOf(t) === label).length > 1;
  }

  snapshot() {
    return {
      labels: this.totes.map((t) => t.text),
      scanned: this.totes.map((t) => this.scanned.has(t.id)),
      screen: this.screen,
    };
  }

  ensureTrailingBlank() {
    const last = this.totes[this.totes.length - 1];
    if (!last || labelOf(last) !== "") this.totes = [...this.totes, { id: this.nextId++, text: "" }];
  }

  changed() {
    this.onChange(this.snapshot());
  }
}
