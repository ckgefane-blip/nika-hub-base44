# NIKA Hub — User Guide

Private gateway for Jael. Free first, $0 paid ceiling by default,
confidential work stays local. Your provider keys are entered **by you, in
the app**, stored encrypted in the vault on your PC — never hardcoded,
never sent in chat, never shown again after entry.

## Start the Hub

1. Windows: run `NIKA-AI-HUB-Setup-1.0.0-rc.64.exe` (Publisher: OTSI Ltd).
   It installs per-user, creates Desktop/Start Menu shortcuts, and registers
   in Windows **Installed apps** with an uninstaller. Your data is preserved
   on upgrade and on uninstall.
2. Launch **NIKA Hub** — it opens as an App in its own window.
3. Adding models is one straight flow on **Providers & Keys**: select a
   provider, paste your key, click **Connect & show models**, and the model
   list rolls out on the same page — Add recommended / Add selected there.
   No page switching needed.

## First-run wizard (new installs)

On first open the setup wizard walks you through six steps:
1. **Welcome** — what the Hub does. 2. **Connect first provider** — pick
one (Groq recommended), Get free key, paste, Connect & test.
3. **Discover** — the Hub reads the provider's model list.
4. **Add model** — your click puts a model in the Jael dropdown.
5. **Test chat** — a public test message with truthful attribution.
6. **Jael token** — where to find `data/jael-ai-token.txt` for Jael.
You can **Skip for now** at any step; progress is saved, and you can run
it again anytime from **Settings & System > Run setup wizard again**.

## Connect your first providers (recommended order)

Do these four first — biggest free capacity, no card for the free tier as
stated on their official pages at last check. One account per provider.

### 1. Google AI Studio / Gemini
1. In the Hub, click **Providers & Keys**.
2. On the **Google AI Studio / Gemini** card, click **Get free key**.
   Google AI Studio opens in your browser.
3. Sign in with your Google account. Click **Get API key**, then
   **Create API key**. Copy the key shown.
4. Back in the Hub card, paste the key into the password field.
5. Click **Connect & test**. Green success = key works and models were
   discovered. Red = read the hint (usually a copied-space or wrong key).
6. Click **Models & Catalog**. For each proposed model you want, click
   **Add model**. Only added models enter the dropdown.

### 2. Groq
1. **Providers & Keys** → **Groq** card → **Get free key** (Groq Console).
2. Register free, open **API Keys**, click **Create API Key**, copy it.
3. Paste on the Groq card → **Connect & test** → **Models & Catalog** →
   **Add model** for the models you want.

### 3. Cerebras
1. **Providers & Keys** → **Cerebras** card → **Get free key**.
2. Register free, create an API key in their console, copy it.
3. Paste on the Cerebras card → **Connect & test** → **Add model**.

### 4. OpenRouter
1. **Providers & Keys** → **OpenRouter** card → **Get free key**.
2. Register free, open **Keys**, create a key, copy it.
3. Paste on the OpenRouter card → **Connect & test** → **Add model**
   (prefer models ending `:free` to stay at $0).

## Everyday use

- **Command Center** — capacity truth: honest ledger lines, proposals
  waiting, alerts. No invented billions.
- **Models & Catalog** — discovery proposals with evidence. Nothing enters
  the dropdown without your **Add model** click. Dismiss or Remind later
  anything you don't want.
- **Jael** — Jael is client #1. Its dropdown shows your approved
  models grouped Free / Trial / Paid / Local, plus `auto:free-first`,
  `auto:best`, `auto:private`.
- **Classification** — default is *internal* for external clients (and your configured default for Jael; *confidential*/*restricted* stay local-only, fail-closed). Choose *public* only for work that may go to unapproved free cloud providers. The Hub enforces this even if a client asks otherwise.
- **Confidential traffic** (Settings → Privacy) — *Local only* by default: confidential material (personal, financial, health) never leaves this machine and fails closed when no local model can answer. Choosing *Approved providers* is an explicit owner decision to let confidential material use the providers you approved; credentials (restricted) still stay local-only under either setting. A blocked request names the rule that raised the class.
- **Paid ceiling** — $0 by default: paid models cannot be drawn, ever,
  silently. Raise it deliberately in Settings only if you decide to pay.
- **Quality Lab** — run eval suites against your approved models; scores
  are measured against expected answers, and the comparison table shows
  measured quality/reliability/latency. Unmeasured = labelled as such.
- **Agents & Integrations** — per-client agent profile: role, token
  budget, classification floor, allowed capacity classes. Budgets are
  enforced; hitting one returns a clear error, never a silent charge.
- **Keys** — remove or rotate any key on its provider card anytime.
  Removing deletes it from the vault.
- **Backup** — Settings → backup with a passphrase you keep safe.
  Restore needs that passphrase; a wrong one writes nothing.

## Troubleshooting

| Symptom | Fix |
|---|---|
| "No models approved yet" | Connect a provider, then Add model in Models & Catalog |
| Connect test fails: auth | Re-copy the key (no spaces); check it's the provider on the card |
| Chat blocked: local-only | The request's content (the error names the rule, e.g. `pii.email`) is confidential/restricted and no local model can answer. Approve a local model (Ollama etc.), or — if you accept that trade-off — set Settings → Privacy → Confidential traffic to *Approved providers*. Credentials (restricted) always need a local model. |
| Chat blocked: budget | Per-client token/$ budget reached — raise it in Agents & Integrations |
| Paid model never used | $0 ceiling is doing its job — raise it in Settings only deliberately |
| Console won't open | Hub window must be running; address is the live root endpoint shown in Settings (http://127.0.0.1:<live port>, no /v1) |
