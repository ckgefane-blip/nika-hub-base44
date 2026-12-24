# NIKA Hub 1.0.0-rc.79 — release notes

Date: 2026-12-25 · branch `rc77-installer-branding-2`

## Why rc.79: the brand palette is corrected

rc.78 shipped the installer, sign-in screen and onboarding tour in chocolate
brown `#3D2B1F` and lime `#C0D930`. That is not the NIKA Hub identity. The
brand book (v1.0, OTSI Ltd.) defines **Hub Navy `#0B1F33`** and **Signal Teal
`#17C3AE`**, with Cloud `#F5F8FA`, White and Dark Gray `#2A3A4A`, set in Inter.
rc.79 replaces every brown/lime surface; nothing else in the product changes.

The updater only offers a release newer than the installed one, so this is a new
version rather than a rebuild of rc.78.

## What changed

1. **Installer and uninstaller.** Welcome, finish, header strip and the
   installing page use Hub Navy with the shipped reversed logo (white wordmark,
   teal bars) exactly as supplied — the generator no longer recolours it. Teal
   rules, a teal progress fill, Dark Gray text on a Cloud details area, and a
   navy and teal Setup icon.
2. **Splash and sign-in.** Navy splash with the real reversed logo and a teal
   progress rule; the account card is white with the real primary logo, navy
   text, a teal primary button with navy text (7.5:1), Inter type and 8 px
   spacing steps. The name is no longer retyped in CSS.
3. **Onboarding tour.** Navy header with the reversed logo, teal primary
   buttons and active step marker, Dark Gray body text.
4. **Sign-up entry point on the sign-in form.** A Hub that already has an owner
   now shows a Sign in / Create account switch above the heading. "Create
   account" opens the first-time owner form (owner name, password, repeat
   password, password rules) in the same card and posts to the same local
   `/api/auth/setup` endpoint; an existing owner is refused with "This Hub
   already has an owner account." and the card returns to Sign in. A fresh Hub
   with no owner still opens directly on the create-account form.
5. **Unchanged:** the owner account, sessions, lockout, onboarding behaviour and
   the owner-data guarantees are exactly those of rc.78.

## rc.78 ↔ rc.79 reconciliation (measured, not assumed)

The consolidation did not reset to rc.78 and did not accept rc.79 blindly — the
two were measured against each other and then merged forward:

- rc.78's release commit is `9f605f4` (*Release v1.0.0-rc.78*); rc.79's branding
  commit is `e9237d6` (*Update UI theme to brand colors*).
  `git merge-base --is-ancestor 9f605f4 e9237d6` succeeds: rc.79 is a **linear
  descendant** of rc.78, so there is no divergent history and nothing to
  re-merge or resolve.
- `git diff 9f605f4 e9237d6` touches only `public/redesign/*`,
  `src/authpage.js`, `electron/installer.nsi`, the four installer bitmaps,
  `scripts/installer-branding.mjs`, `tests/`, `docs/`,
  `.github/workflows/release-windows-installer.yml` and `package.json`. **No
  server, routing, database, auth, lifecycle or update logic changed**, which is
  why rc.78's proven behaviour is the untouched base of this release.
- Everything this pass adds sits on top of that lineage: brand corrections in
  the design system, the sign-in page, the update window and the capacity
  indicators, plus `tests/rc79-brand.test.mjs`. No rc.78 file was reverted.

## Whole-application brand audit (this consolidation pass)

Surfaces the Hub actually serves: the console design system
(`public/redesign/hub.css`, `onboarding.css`, `app/*.js`), the splash and
sign-in page (`src/authpage.js`) and the update window (`src/server.js`).

Deliberately out of scope, with reasons rather than silence:
`public/index.html` and `public/base44/*` are the deprecated monolithic UI that
`src/server.js` no longer serves (F-20) and are kept byte-identical; the
provider tints in `src/base44.js` (`TINTS`) are third-party marks (Anthropic
orange, Google blue, …), not NIKA chrome.

Gaps found and fixed in both themes:

1. Code block ink `#E6EDF3` → `#D2DDE7`, comment `#8FA3B5` → `#A7B8C8`, copy
   control `#d5e4dd` → `#D2DDE7` — off-brand blue-greys on navy.
2. No-JavaScript card `#0d1914`/`#e1e7e2` → `#0B1F33`/`#DCE5ED`, and its
   `system-ui` 14 px type → Inter 16 px (brand body step).
3. Active lifecycle chip ink `var(--ok-ink, #0d1914)` → `var(--accent-ink,
   #0B1F33)`; `--ok-ink` was never defined, so the fallback always won.
4. Scrim `rgba(3,8,14,.72)` → `rgba(11,31,51,.72)` and a card shadow
   `rgba(12,28,21,.09)` → `rgba(11,31,51,.09)` — navy, not green-black.
5. Capacity meter 75 % band `#c68925` (brown-gold) → `var(--warn)` `#E8C547`.
6. Update window: `#EAF6F8` → White, `#B9D6DE` → `#A7B8C8`, `#FFB4A2` →
   `#FF8A8D`, `#04222B` → `#0B1F33`, a Segoe-first stack → Inter with the
   bundled face, and 13.5/12.5 px → the 13 px caption step.
7. Sign-in: `#FDEEEE` → `#FBEBEC` (brand danger soft) and the lead paragraph
   14 px → the 16 px body step.
8. Onboarding tour type returned to the brand scale (12/11.5/19/14/13.5/12.5 px
   → 13/13/20/16/13/13 px).

## Verification (measured on this tree)

- `node tests/rc79-brand.test.mjs` — **9 passed, 0 failed**: zero off-brand
  colours and zero legacy brown/lime on any served surface, every colour a
  brand-book colour, every font size on the 13/16/20/28/40 scale, Inter
  everywhere, both themes resolving to brand tokens, teal always carrying navy
  ink, capacity/status on semantic tokens, logo artwork used as delivered, and
  all four installer/uninstaller bitmaps navy with teal bars.
- Full suite in the app container: **all 34 `tests/*.test.mjs` exited 0**
  (rc72-upgrade 5/5, rc77 13/13, rc79 4/4, rc79-brand 9/9, classifier 53/53,
  provider-lifecycle 15/15, rc49 31/31, router2 17/17 …) and `tests/run.mjs`
  reported **52 passed, 0 failed**.
- Running app, signed in as the sandbox owner: dark `html`/`body`
  `rgb(11,15,20)` with the sidebar at `rgb(11,31,51)`; light `html`/`body`
  `rgb(245,248,250)` (Cloud) with `rgb(11,31,51)` ink; Inter in both; the
  sign-in primary button computes `rgb(11,31,51)` navy ink on teal; the
  onboarding "Getting started" step 1 renders in both themes.

## Tag provenance defect (reported, not silently fixed)

`v1.0.0-rc.77`, `v1.0.0-rc.78` and `v1.0.0-rc.79` all point at **`09fb648`**,
the tip of `main`, whose `package.json` declares `1.0.0-rc.70` — 11 commits
behind this branch. The tags therefore do not describe the code they name. The
real rc.78 source is `9f605f4` and the rc.79 branding source is `e9237d6` on
`rc77-installer-branding-2`. Retagging is a maintainer action and is left
undone here rather than rewritten silently.

## Windows installer

| | |
|---|---|
| File | `NIKA-AI-HUB-Setup-1.0.0-rc.79.exe` |
| Size and SHA-256 | published in this release's `update-manifest.json`, measured from the published file itself (never typed) |
| PE FileVersion / ProductVersion | `1.0.0.79` |
| Signing | **unsigned** — no Authenticode certificate exists, so SmartScreen will warn |

The progress bar uses a classic (non-themed) bar so the teal fill is honoured
where Windows allows it; Windows 10/11 with themes on can still draw the system
accent colour, which the script cannot override.

## Owner data and update feed

Unchanged from rc.78: `%APPDATA%\NIKA AI HUB\data` is separate from the program
files, install-over keeps every credential, key, setting and the owner account,
and the feed `https://github.com/ckgefane-blip/nika-hub-base44/releases/latest/download/update-manifest.json`
moves to the newest release, so rc.76–rc.78 installs that point at it see rc.79.
