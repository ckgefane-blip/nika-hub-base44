# NIKA Hub installer helper (rc.84 exe-lock fix).
# Closes ONLY processes whose executable lives under the install directory
# (main exe + Electron helpers). Same-name processes elsewhere, Setup itself
# (-ExcludePid / -SetupPath) and unrelated programs are never touched.
# Never uses taskkill /T: in-app update launches Setup from the Hub, so a
# tree-kill would kill Setup before it installs.
# Exit 0 = no install-dir process remains. Exit 3 = still running (PIDs on
# stdout). Exit 2 = process enumeration unavailable; caller must not proceed.
param(
  [Parameter(Mandatory=$true)][string]$InstallDir,
  [Parameter(Mandatory=$true)][string]$ExeName,
  [int]$ExcludePid = 0,
  [string]$SetupPath = ''
)
$ErrorActionPreference = 'SilentlyContinue'
try { $root = [IO.Path]::GetFullPath($InstallDir).TrimEnd('\') + '\' }
catch { Write-Output 'bad-install-dir'; exit 2 }
$setupFull = ''
if ($SetupPath) { try { $setupFull = [IO.Path]::GetFullPath($SetupPath) } catch {} }

function Get-HubProcesses {
  $all = Get-CimInstance Win32_Process -ErrorAction Stop
  @($all | Where-Object {
    $_.ExecutablePath -and $_.ProcessId -ne $PID -and $_.ProcessId -ne $ExcludePid -and
    ([IO.Path]::GetFullPath($_.ExecutablePath)).StartsWith($root, [StringComparison]::OrdinalIgnoreCase) -and
    (-not $setupFull -or ([IO.Path]::GetFullPath($_.ExecutablePath)) -ine $setupFull)
  })
}
function Wait-Gone([int]$Seconds) {
  $deadline = (Get-Date).AddSeconds($Seconds)
  while ((Get-Date) -lt $deadline) {
    if ((Get-HubProcesses).Count -eq 0) { return $true }
    Start-Sleep -Milliseconds 250
  }
  return ((Get-HubProcesses).Count -eq 0)
}

try { $procs = Get-HubProcesses } catch { Write-Output 'enumerate-failed'; exit 2 }
if ($procs.Count -eq 0) { exit 0 }

# 1a) Graceful quit signal: a second instance carrying --quit-for-update
#     tells the running Hub (single-instance lock) to quit for real, tray
#     included. Only sent when a Hub is already running, so this never
#     starts one. Older builds ignore the flag; steps 1b/2 then apply.
try { Start-Process -FilePath (Join-Path $InstallDir $ExeName) -ArgumentList '--quit-for-update' -WindowStyle Hidden } catch {}
if (Wait-Gone 8) { exit 0 }
# Re-verify a PID still belongs to an install-dir executable immediately
# before acting on it (PID-reuse race: the enumerated process may have
# exited and its PID been recycled by an unrelated program).
function Test-StillHub([int]$ProcessId) {
  try {
    $now = Get-CimInstance Win32_Process -Filter "ProcessId=$ProcessId" -ErrorAction Stop
  } catch { return $false }
  if (-not $now -or -not $now.ExecutablePath) { return $false }
  if ($now.ProcessId -eq $PID -or $now.ProcessId -eq $ExcludePid) { return $false }
  $path = [IO.Path]::GetFullPath($now.ExecutablePath)
  if (-not $path.StartsWith($root, [StringComparison]::OrdinalIgnoreCase)) { return $false }
  if ($setupFull -and $path -ieq $setupFull) { return $false }
  return $true
}
# 1b) WM_CLOSE to main-exe windows (tray app may intercept; step 2 exists).
foreach ($p in (Get-HubProcesses)) {
  if ($p.Name -ieq $ExeName -and (Test-StillHub $p.ProcessId)) {
    $gp = Get-Process -Id $p.ProcessId -ErrorAction SilentlyContinue
    if ($gp -and $gp.Path -and ([IO.Path]::GetFullPath($gp.Path)).StartsWith($root, [StringComparison]::OrdinalIgnoreCase)) {
      [void]$gp.CloseMainWindow()
    }
  }
}
if (Wait-Gone 3) { exit 0 }

# 2) Force only the verified install-dir PIDs, youngest first (helpers
#    before the main process), re-verifying each PID's executable path at
#    kill time, then verify they are really gone so the exe and DLL locks
#    are released before Setup touches any file.
foreach ($p in (Get-HubProcesses | Sort-Object CreationDate -Descending)) {
  if (Test-StillHub $p.ProcessId) {
    Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue
  }
}
if (Wait-Gone 15) { exit 0 }
$left = Get-HubProcesses
Write-Output ('still-running: ' + (($left | ForEach-Object { "$($_.Name)#$($_.ProcessId)" }) -join ','))
exit 3