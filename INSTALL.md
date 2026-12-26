# NIKA Hub — portable install

Honest status: unsigned portable build. The NSIS installer + Authenticode
signing are still pending (no Wine/makensis on the build VM; the signing
certificate is an owner input). Windows may therefore show a SmartScreen
warning — that is expected for this unsigned build, not a sign of damage.

## Minimum requirements (floor — any PC meeting these works; more is used if present)

1. Windows 10 or 11, 64-bit (macOS and Linux also work with the same steps,
   using `node src/server.js` instead of the .bat file).
2. Node.js 24 or newer (free, from https://nodejs.org). Nothing else to
   install — the app has no npm dependencies to download.
3. 2 GB free RAM and 500 MB free disk for the Hub itself. Local models
   (Ollama / llama.cpp etc.) need extra RAM/disk of their own, on top of this.
4. No particular PC, GPU or brand is required. The Hub detects what the
   machine offers at runtime and uses what is there.

## Install and first run (Windows, step by step)

1. Check Node.js: press the Windows key, type `cmd`, press Enter. In the
   black window type `node --version` and press Enter.
   - If it prints `v24.` or higher (for example `v24.11.0`), go to step 3.
   - If it prints a lower version, or "not recognized", go to step 2.
2. Install Node.js: open https://nodejs.org, download the Windows installer
   for version 24 or newer, run it, and accept the defaults. Then repeat
   step 1 to confirm `node --version` now shows v24 or higher.
3. Unzip: right-click `NIKA-AI-HUB-portable-1.0.0-rc.1.zip`, choose
   "Extract All…", and extract it to a folder you can find again
   (for example `Documents\NIKA-AI-HUB`). Do not run it from inside the zip.
4. Start: open the extracted folder and double-click `START-NIKA-AI-HUB.bat`.
   A black window opens and stays open — that window IS the Hub running.
   Do not close it while you use the Hub.
5. Open the console: your browser should open http://127.0.0.1:8317 by
   itself. If it does not, open your browser and type that address exactly.
   (127.0.0.1 means "this PC" — the console is not on the internet and
   nobody else can reach it.) The first visit shows the NIKA Hub splash and
   then **Create your owner account**: pick a password of at least 8
   characters. It is stored only in this Hub's own `data` folder, salted and
   hashed, and is never sent anywhere — there is no cloud account. After that
   the console opens, and every later visit asks for that password.
6. Find the Jael token: in the extracted folder, open the `data` folder
   (created on first run) and open `jael-ai-token.txt`. That one line is the
   key Jael uses to talk to the Hub. Keep it private — do not share
   it, post it, or put it in screenshots. If it ever leaks, rotate it from
   the console/API and the old token stops working immediately.
7. First-run wizard: on first open, follow the 6-step wizard
   (welcome → connect provider → discover → Add model → test chat →
   Jael token), or Skip for now and use Providers & Keys directly.
8. Add a model: in the console, add a provider with your own API key, then
   approve a model from Discover / Add model. Until you do this, the model
   list honestly shows "No models approved yet" — nothing is faked as ready.
   The paid-spend ceiling defaults to $0, so paid models cannot be drawn
   until you deliberately raise it.
9. Stop the Hub: click the black window from step 4 and press Ctrl+C, or
   simply close that window. Your data stays in the `data` folder for the
   next start.

## Connect your first provider (free key, entered in the app)

1. Open http://127.0.0.1:8317 and click **Providers & Keys**.
2. On the Groq card (recommended first), click **Get free key** — the official
   Groq page opens. Register free and copy your API key.
3. Back in the Hub, paste the key on the Groq card and click **Connect & test**.
   The key is stored encrypted in the Hub vault on this PC only. It is never
   hardcoded, never shown again, and you can remove/rotate it on the card.
4. Open **Models & Catalog** and click **Add model** for each model you want.
5. Open **Jael**, paste the token from `data\jael-ai-token.txt`, pick the
   model, set classification to public for a first test, and send a message.

## Where things live

- Your data (database, vault key, Jael token, backups): the `data` folder
  next to `START-NIKA-AI-HUB.bat`. Back up that folder, or use the console
  backup (passphrase-encrypted) — restore with the Hub stopped:
  `node src\cli.js restore <backup-file.enc> <your-passphrase>`
- Console address: http://127.0.0.1:8317 (this PC only).
- Jael token file: `data\jael-ai-token.txt`.

## If something goes wrong

1. "Node.js 24+ required" in the black window → do steps 1–2 above, then
   double-click the .bat again.
2. Browser shows "can't reach this page" → the Hub window (step 4) is not
   running, or was closed. Double-click `START-NIKA-AI-HUB.bat` again.
3. Port already in use → another copy of the Hub is already running; use
   that one, or close its black window first, then start again.
