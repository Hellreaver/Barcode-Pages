// Drives the page in Chromium at Pixel 8a and Pixel 8 Pro sizes: types and pastes codes, opens
// the barcodes, marks one scanned, goes Back, reloads, and turns the off switch on. Saves each
// screen and each barcode as PNGs for decode_screens.py, and fails on any page error or a
// request the Content-Security-Policy blocks.
//
// Run: python serve.py &  then  node screens.mjs [outDir] [baseUrl]
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

// require, not import: it finds a Playwright installed globally (NODE_PATH).
const { chromium } = createRequire(import.meta.url)("playwright");

const out = path.resolve(process.argv[2] ?? "screens");
const base = process.argv[3] ?? "http://127.0.0.1:8765/";
fs.mkdirSync(out, { recursive: true });

const DEVICES = [
  { name: "pixel8a", width: 411, height: 914, scale: 2.625 },
  { name: "pixel8pro", width: 448, height: 997, scale: 3 },
];
const expected = [];
const problems = [];
const check = (ok, what) => { if (!ok) problems.push(what); };

// CHROME_PATH: a Chromium build when Playwright's own download is missing.
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
for (const d of DEVICES) {
  const context = await browser.newContext({
    viewport: { width: d.width, height: d.height },
    deviceScaleFactor: d.scale,
    isMobile: true,
    hasTouch: true,
    serviceWorkers: "block",
  });
  const page = await context.newPage();
  page.on("pageerror", (e) => problems.push(`${d.name} page error: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") problems.push(`${d.name} console: ${m.text()}`); });
  let status = '{"enabled": true, "message": ""}';
  await page.route("https://raw.githubusercontent.com/**", (r) =>
    r.fulfill({ status: 200, body: status, headers: { "access-control-allow-origin": "*" } }));

  await page.goto(base);
  await page.waitForSelector("#entry:not([hidden])");
  await page.evaluate(() => document.fonts.ready);
  check(await page.evaluate(() => document.activeElement?.getAttribute("aria-label")) === "Tote 1", `${d.name}: first box not focused`);
  check(await page.isVisible("#example"), `${d.name}: example label not shown on an empty list`);
  await page.screenshot({ path: `${out}/${d.name}-1-empty.png` });

  await page.keyboard.type("z13334");
  await page.keyboard.press("Enter");
  await page.keyboard.type("tl0A1B-2");
  await page.keyboard.press("Enter");
  // A pasted list fills one box per line.
  await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.setData("text/plain", "y98760\ndispense 25\nZ13334");
    document.activeElement.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  await page.waitForTimeout(100);
  const shown = await page.$$eval(".tote .shown", (els) => els.map((e) => e.textContent));
  const typed = await page.$$eval(".tote input", (els) => els.map((e) => e.value));
  check(JSON.stringify(shown) === JSON.stringify(["Z13334", "TL0a1b-2", "Y98760", "DISPENSE 25", "Z13334", ""]), `${d.name}: shown ${JSON.stringify(shown)}`);
  check(typed[0] === "z13334", `${d.name}: the field rewrote what was typed: ${typed[0]}`);
  check(await page.locator(".chip.warn:visible").count() === 2, `${d.name}: Listed twice not on both Z13334 rows`);
  check((await page.textContent("#next")).trim() === "Next › 5 barcodes", `${d.name}: Next says ${await page.textContent("#next")}`);
  await page.screenshot({ path: `${out}/${d.name}-2-list.png` });

  // Remove the duplicate, then open the barcodes.
  await page.click('[aria-label="Remove tote 5"]');
  await page.click("#next");
  await page.waitForSelector("#barcodes:not([hidden])");
  await page.waitForTimeout(300);
  const labels = await page.$$eval(".bc-label", (els) => els.map((e) => e.textContent));
  check(JSON.stringify(labels) === JSON.stringify(["Z13334", "TL0a1b-2", "Y98760", "DISPENSE 25"]), `${d.name}: cards ${JSON.stringify(labels)}`);
  const canvases = await page.$$("canvas.bc-plate");
  for (let i = 0; i < canvases.length; i++) {
    const file = `${d.name}-barcode-${i + 1}.png`;
    await canvases[i].scrollIntoViewIfNeeded();
    await canvases[i].screenshot({ path: `${out}/${file}` });
    expected.push({ file, text: labels[i] });
    // Each bar must sit on whole device pixels: the canvas is exactly the device-pixel size.
    const fit = await canvases[i].evaluate((c) => [c.width, Math.round(c.getBoundingClientRect().width * devicePixelRatio)]);
    check(fit[0] === fit[1], `${d.name}: canvas ${i + 1} is ${fit[0]}px for ${fit[1]} device px`);
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.locator(".bc-card button").nth(1).click();
  check((await page.textContent("#scan-count")) === "1 of 4 marked scanned", `${d.name}: ${await page.textContent("#scan-count")}`);
  await page.screenshot({ path: `${out}/${d.name}-3-barcodes.png` });

  // Reload keeps the list and the mark; the phone's Back returns to the list.
  await page.reload();
  await page.waitForSelector("#barcodes:not([hidden])");
  check((await page.textContent("#scan-count")) === "1 of 4 marked scanned", `${d.name}: reload lost the mark`);
  await page.goBack();
  await page.waitForSelector("#entry:not([hidden])");
  check((await page.$$eval(".tote .shown", (els) => els.length)) === 5, `${d.name}: Back did not return to the 4-tote list`);

  await page.click("#open-share");
  await page.waitForSelector("#share:not([hidden])");
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${out}/${d.name}-4-share.png` });
  expected.push({ file: `${d.name}-4-share.png`, text: "https://barcode-pages-cm7.pages.dev/", format: "QRCode" });
  await page.click("#share [data-back]");
  await page.waitForSelector("#entry:not([hidden])");

  // Clear all takes two taps.
  await page.click("#clear");
  check((await page.textContent("#clear")) === "Tap again", `${d.name}: Clear all did not ask again`);
  await page.click("#clear");
  check((await page.$$eval(".tote", (els) => els.length)) === 1, `${d.name}: Clear all left rows`);

  // The off switch.
  status = '{"enabled": False, "message": "Back Monday"}';
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForSelector("#locked:not([hidden])");
  check((await page.textContent("#locked-body")) === "Back Monday", `${d.name}: locked message`);
  await page.screenshot({ path: `${out}/${d.name}-5-locked.png` });
  status = '{"enabled": true}';
  await page.click("#retry");
  await page.waitForSelector("#entry:not([hidden])");
  await context.close();
}
await browser.close();

fs.writeFileSync(`${out}/expected.json`, JSON.stringify(expected, null, 1));
if (problems.length) {
  console.log(problems.join("\n"));
  process.exit(1);
}
console.log(`screens OK, ${expected.length} codes to decode in ${out}`);
