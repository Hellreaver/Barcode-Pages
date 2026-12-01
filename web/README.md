# Barcode-Pages on the web

The tote list and barcode screens of the Android app as one static page, at
**https://barcode-pages-cm7.pages.dev/**. It runs entirely in the phone's browser: no server code, no
accounts, and the codes typed never leave the phone. Phones that block installs from outside the
Play Store can still open it.

## What it does and doesn't do

- Same tote list as the app: case rules (`labelCase`), paste a list, `Listed twice`, blank rows
  pruned, Clear all with a second tap, `Next › N barcodes`.
- Same barcode cards: Code 128 on whole device pixels with a 10-module margin, Mark scanned.
- Keeps the screen on while barcodes show (Screen Wake Lock API). A web page can't raise the
  brightness, so the barcode screen asks for it.
- The list lives in `sessionStorage`: a reload or the browser dropping the tab brings it back,
  closing the tab clears it, as the app forgets it when swiped away.
- Reads the same `status.json` off switch on every open, at most hourly, with the same 7-day
  rule (kept in `localStorage`).
- Works offline after the first visit (`sw.js`), and can be added to the home screen.
- No printing; that stays in the Android app.
- `noindex`: search engines are asked not to list it.

## Files

`site/` is published as is; there is no build step.

- `index.html`, `style.css`: the three screens and the locked screen, Lemon house style.
- `app.js`: screens, Back button, barcode drawing, wake lock, share, off switch check.
- `store.js`: the tote list (port of `ToteStore.kt`).
- `code128.js`: Code 128 encoder, fewest symbols with code sets B and C (same widths as ZXing's
  compact mode), and the whole-pixel layout (port of `Barcode.kt`).
- `killswitch.js`: port of `KillSwitch.kt`.
- `sw.js`, `manifest.webmanifest`, icons, `qr.svg` (made by `tools/make-assets.py`).
- `_headers`: Cloudflare Pages response headers, including the Content-Security-Policy.
- `fonts/`: Barlow and IBM Plex Mono, SIL Open Font License 1.1.

The version shown on the Share screen is `VERSION` in `app.js`: v0.1, v0.2 …, one step per
published change.

## Hosting

Cloudflare Pages, free plan, project `barcode-pages`, on its own `barcode-pages-cm7.pages.dev` address (no
custom domain, so the address names no one). It is a Direct Upload project, not connected to
Git: **a push does not publish the site.** After a web change is on `main`, publish `web/site`
with Wrangler from a machine logged in to the account:

```
npx wrangler pages deploy web/site --project-name barcode-pages --branch main
```

Check the result at https://barcode-pages-cm7.pages.dev. `web/**` is in
the release workflow's `paths-ignore`, so a web-only push doesn't cut a new APK release either.

## Tests

```
node --test web/test/unit.test.mjs
```

The same cases as `ToteStoreTest.kt` and `KillSwitchTest.kt`, plus Code 128 widths.

```
node web/test/modules.mjs Z13334 TL0a1b-2 | python web/test/decode.py
```

Encodes codes and decodes them with zxing-cpp (`pip install zxing-cpp numpy`).

Screens, in Chromium at Pixel 8a (411 x 914) and Pixel 8 Pro (448 x 997):

```
python web/test/serve.py &
node web/test/screens.mjs out
python web/test/decode_screens.py out
```

`serve.py` sends the `_headers` headers, so a Content-Security-Policy block fails the test.
`screens.mjs` types and pastes codes, opens the barcodes, marks one scanned, reloads, goes
Back, clears, and turns the off switch on, saving PNGs; `decode_screens.py` reads every
barcode and the share QR code back with zxing-cpp.
