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

**How to fetch it:** open the run in the Actions tab and download the
artifact, or `gh run download <run-id> -n
nika-ai-hub-windows-installer-<version>`. Artifacts expire after 30 days; a
`workflow_dispatch` run regenerates the same installer.

**Build outcome (first push-triggered run):** success.
- Run: [51699748514](https://github.com/ckgefane-blip/nika-hub-base44/actions/runs/51699748514)
  — event `push`, branch `rc77-installer-branding-3`, commit `c04a87d`,
  job `windows-installer` completed successfully in ~3 minutes.
- Version read from `package.json`: `1.0.0-rc.70`; `makensis` wrote
  `release/NIKA-AI-HUB-Setup-1.0.0-rc.70.exe`
  (`Total size: 119760627 bytes`).
- Measured: size **119,760,627 bytes**, SHA-256
  `ca2e3d67e36397fda6b824c21275d0b958119927bd0af43b173f5509f9c82497`
  (printed by the workflow and written into `build-info.txt` and the
  `.sha256` file).
- Artifact: `nika-ai-hub-windows-installer-1.0.0-rc.70`, 3 files
  (EXE, `.sha256`, `build-info.txt`), 119,761,847 bytes zipped, id
  `17813744477`, downloadable until 2027-01-24 (30-day retention).
- No release, tag or manifest was created by this workflow: the newest
  release is still `v1.0.0-rc.79` (published before this run). The build is
  unsigned, so Windows SmartScreen warns on first run — expected.

**Assets restored for this branch:** `electron/icon.ico`, `electron/icon.png`,
`electron/header.bmp`, `electron/welcome.bmp` are referenced by
`electron/electron-builder.json` and `electron/installer.nsi` but were absent
from this branch's tree, so `makensis` could not compile. They were taken
unchanged from `rc77-installer-branding-2`, where the same installer
configuration builds them into the branded Setup exe.
