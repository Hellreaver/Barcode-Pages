// The same cases as ToteStoreTest.kt and KillSwitchTest.kt, so both versions behave alike.
// Run: node --test web/test/
import { test } from "node:test";
import assert from "node:assert/strict";
import { ToteStore, labelCase, labelOf } from "../site/store.js";
import { lockFor, afterCheck, parse, MAX_SILENCE_MS } from "../site/killswitch.js";
import { modules, layout, QUIET_MODULES } from "../site/code128.js";

const labels = (store) => store.totes.map(labelOf);
const last = (store) => store.totes[store.totes.length - 1].id;

test("typing in the last row adds another blank row", () => {
  const store = new ToteStore();
  assert.deepEqual(labels(store), [""]);
  store.edit(last(store), "E");
  assert.deepEqual(labels(store), ["E", ""]);
  store.edit(store.totes[0].id, "Z13334");
  assert.deepEqual(labels(store), ["Z13334", ""]);
  store.edit(last(store), "Z13027");
  assert.deepEqual(labels(store), ["Z13334", "Z13027", ""]);
});

test("a pasted list splits into rows and focus moves past it", () => {
  const store = new ToteStore();
  const focus = store.edit(last(store), "Z13334\nZ13027,Y98760\n");
  assert.deepEqual(labels(store), ["Z13334", "Z13027", "Y98760", ""]);
  assert.equal(focus, last(store));
});

test("a fresh store starts empty", () => {
  const first = new ToteStore();
  first.edit(last(first), "z13334");
  assert.deepEqual(labels(new ToteStore()), [""]);
});

test("a snapshot restores the list, marks and screen", () => {
  let saved = null;
  const first = new ToteStore(null, (s) => { saved = s; });
  first.edit(last(first), "Z13334");
  first.edit(last(first), "Z13027");
  first.toggleScanned(first.totes[1].id);
  first.showBarcodes();

  const second = new ToteStore(JSON.parse(JSON.stringify(saved)));
  assert.deepEqual(labels(second), ["Z13334", "Z13027", ""]);
  assert.deepEqual([...second.scanned], [second.totes[1].id]);
  assert.equal(second.screen, "barcodes");
  second.edit(last(second), "y98760");
  assert.equal(new Set(second.totes.map((t) => t.id)).size, second.totes.length);
});

test("a restored barcodes screen with no totes opens the list", () => {
  assert.equal(new ToteStore({ labels: [""], scanned: [false], screen: "barcodes" }).screen, "entry");
  assert.equal(new ToteStore({ labels: "junk", screen: "nowhere" }).screen, "entry");
});

test("lowercase typing and pasting becomes capitals", () => {
  const store = new ToteStore();
  store.edit(last(store), "z13334");
  assert.deepEqual(labels(store), ["Z13334", ""]);
  store.edit(last(store), "y98760\ntote-ab");
  assert.deepEqual(labels(store), ["Z13334", "Y98760", "TOTE-AB", ""]);
});

test("typed text is kept as typed and only the label is capitalized", () => {
  const store = new ToteStore();
  store.edit(last(store), "z13334");
  assert.equal(store.totes[0].text, "z13334");
  assert.equal(labelOf(store.totes[0]), "Z13334");
  // One char in, one char out, so the shown text never drifts from the caret.
  assert.equal(labelCase("ß").length, 1);
});

test("trip labels keep their lowercase trip id", () => {
  assert.equal(labelCase("TL0a1b-2"), "TL0a1b-2");
  assert.equal(labelCase("TL0A1B-2"), "TL0a1b-2");
  assert.equal(labelCase("tl0a1b-2"), "TL0a1b-2");
  assert.equal(labelCase("TL0A1B-1"), "TL0a1b-1");
  assert.equal(labelCase("tl4821-1"), "TL4821-1");
  assert.equal(labelCase("z13334"), "Z13334");
  assert.equal(labelCase("y98760"), "Y98760");
  assert.equal(labelCase("t12345"), "T12345");
  assert.equal(labelCase("t"), "T");
});

test("changing only the case keeps the scanned mark", () => {
  const store = new ToteStore();
  store.edit(last(store), "z13334");
  const id = store.totes[0].id;
  store.toggleScanned(id);
  store.edit(id, "Z13334");
  assert.ok(store.scanned.has(id));
});

test("editing a label clears its scanned mark", () => {
  const store = new ToteStore();
  store.edit(last(store), "z13334");
  const id = store.totes[0].id;
  store.toggleScanned(id);
  store.edit(id, "z13335");
  assert.ok(!store.scanned.has(id));
});

test("blank middle rows are pruned but the trailing one stays", () => {
  const store = new ToteStore();
  store.edit(last(store), "a");
  store.edit(last(store), "b");
  store.edit(store.totes[0].id, "");
  assert.deepEqual(labels(store), ["", "B", ""]);
  store.pruneBlanks();
  assert.deepEqual(labels(store), ["B", ""]);
});

test("Next needs one tote and Clear starts over", () => {
  const store = new ToteStore();
  store.showBarcodes();
  assert.equal(store.screen, "entry");
  store.edit(last(store), "z13334");
  store.showBarcodes();
  assert.equal(store.screen, "barcodes");
  store.clearAll();
  assert.deepEqual(labels(store), [""]);
  assert.equal(store.screen, "entry");
  assert.equal(store.scanned.size, 0);
});

test("duplicates are flagged", () => {
  const store = new ToteStore();
  store.edit(last(store), "z13334, z13334, Z13027");
  assert.ok(store.isDuplicate(store.totes[0]));
  assert.ok(!store.isDuplicate(store.totes[2]));
});

test("a space stays inside the code", () => {
  const store = new ToteStore();
  store.edit(last(store), "dispense 25");
  assert.deepEqual(labels(store), ["DISPENSE 25", ""]);
  store.edit(store.totes[0].id, " put 1 ");
  assert.equal(labelOf(store.filled[0]), "PUT 1");
  assert.equal(store.totes[0].text, " put 1 ");
});

// ---- Off switch ----

const t0 = 1_700_000_000_000;
const day = 24 * 60 * 60 * 1000;

test("a copy that never reached GitHub locks after 7 days", () => {
  const s = { firstSeen: t0, lastOk: null, answer: null };
  assert.equal(lockFor(s, t0).kind, "open");
  assert.equal(lockFor(s, t0 + 7 * day).kind, "open");
  assert.equal(lockFor(s, t0 + MAX_SILENCE_MS + 1).kind, "nocontact");
});

test("the 7 days count from the last good check, and a failed check changes nothing", () => {
  const s = afterCheck({ firstSeen: t0, lastOk: null, answer: null }, { enabled: true, message: "" }, t0 + 6 * day);
  assert.equal(lockFor(s, t0 + 12 * day).kind, "open");
  assert.equal(lockFor(s, t0 + 14 * day).kind, "nocontact");
  assert.deepEqual(afterCheck(s, null, t0 + 13 * day), s);
});

test("enabled false locks with the message, until a check says true", () => {
  let s = afterCheck({ firstSeen: t0, lastOk: null, answer: null }, { enabled: false, message: "Paused for now" }, t0);
  assert.deepEqual(lockFor(s, t0 + 1), { kind: "off", message: "Paused for now" });
  assert.deepEqual(lockFor(afterCheck(s, null, t0 + day), t0 + day), { kind: "off", message: "Paused for now" });
  s = afterCheck(s, { enabled: true, message: "" }, t0 + day);
  assert.equal(lockFor(s, t0 + 2 * day).kind, "open");
});

test("a clock rolled back more than a day locks", () => {
  const s = afterCheck({ firstSeen: t0, lastOk: null, answer: null }, { enabled: true, message: "" }, t0 + 3 * day);
  assert.equal(lockFor(s, t0 + 3 * day - day / 2).kind, "open");
  assert.equal(lockFor(s, t0 + 3 * day - 2 * day).kind, "nocontact");
});

test("status.json parsing", () => {
  assert.deepEqual(parse('{"enabled": true, "message": ""}'), { enabled: true, message: "" });
  assert.deepEqual(parse('{"enabled": false, "message": " Back Monday "}'), { enabled: false, message: "Back Monday" });
  assert.deepEqual(parse("{}"), { enabled: true, message: "" });
  assert.equal(parse("404: Not Found"), null);
  assert.equal(parse(""), null);
  // Android's reader takes True and False in any case; so does this one.
  assert.deepEqual(parse('{\n  "enabled": False,\n  "message": "Cheatin"\n}\n'), { enabled: false, message: "Cheatin" });
  assert.deepEqual(parse('{"enabled": FALSE}'), { enabled: false, message: "" });
  assert.deepEqual(parse('{"enabled": True}'), { enabled: true, message: "" });
  assert.deepEqual(parse('{"enabled": "false"}'), { enabled: false, message: "" });
});

// ---- Code 128 ----

test("set C packs digit runs, so Z13334 is 90 modules, the same width ZXing draws", () => {
  // Start B, Z, 1, Code C, 33, 34, then the check symbol and the 13-module stop.
  assert.equal(modules("Z13334").length, 7 * 11 + 13);
  assert.equal(modules("12345678").length, 6 * 11 + 13);
  assert.equal(modules("é"), null);
  assert.equal(modules(""), null);
});

test("layout leaves at least the 10-module quiet zone", () => {
  for (const width of [900, 1079, 1176, 1344]) {
    const mods = modules("TL0a1b-2").length;
    const { modulePx, left } = layout(width, mods);
    assert.ok(left >= QUIET_MODULES * modulePx);
    assert.ok(width - left - mods * modulePx >= QUIET_MODULES * modulePx);
  }
});
