# HANDOVER — NIKA Hub

## Permanent Windows installer build (GitHub Actions)

**Workflow:** `.github/workflows/build-windows-installer.yml`
(name: `build-windows-installer`)

**Purpose:** build the Windows installer from this repository on GitHub's own
runners, so a downloadable `NIKA-AI-HUB-Setup-<version>.exe` can be produced
without Base44, without the owner's Windows machine and without any temporary
development container. It is a **build-only** workflow: it never creates a
release, tag or update manifest and has `permissions: contents: read`.

**Procedure used:** the documented cross-build in `docs/WINDOWS-INSTALLER.md`,
unchanged — `ubuntu-latest`, `nsis` from apt, `electron-builder --win dir --x64
--config electron/electron-builder.json`, then `makensis` on the existing
`electron/installer.nsi` with `-DUNPACKED` / `-DOUTFILE` overrides. Same
architecture as `release-windows-installer.yml`, which is not touched.

**Triggers:**
- `workflow_dispatch` — manual run from the Actions tab.
- `push` that adds or changes `.github/workflows/build-windows-installer.yml`
  on `rc77-installer-branding-2` (also listed for `rc77-installer-branding-3`,
  the branch this file was added on). Any later edit to the workflow file
  re-runs the build.

**Version:** read from `package.json` at build time (`node -p
"require('./package.json').version"`) and passed to `makensis` as the output
file name — no version is hardcoded in the workflow.

**Artifact naming:**
- Artifact: `nika-ai-hub-windows-installer-<version>` (e.g.
  `nika-ai-hub-windows-installer-1.0.0-rc.70`), retention 30 days.
- Contents: `NIKA-AI-HUB-Setup-<version>.exe`,
  `NIKA-AI-HUB-Setup-<version>.exe.sha256` (real `sha256sum` output) and
  `build-info.txt` (version, byte size, SHA-256, commit, run URL, tool
  versions, unsigned note).

**Build outcome:** _pending the first run._

**Assets restored for this branch:** `electron/icon.ico`, `electron/icon.png`,
`electron/header.bmp`, `electron/welcome.bmp` are referenced by
`electron/electron-builder.json` and `electron/installer.nsi` but were absent
from this branch's tree, so `makensis` could not compile. They were taken
unchanged from `rc77-installer-branding-2`, where the same installer
configuration builds them into the branded Setup exe.
