import { shell } from "electron";
import { execFile } from "node:child_process";
import { lstat, readdir, realpath, stat } from "node:fs/promises";
import { isAbsolute, join, win32 } from "node:path";
import { promisify } from "node:util";
import type {
  ClockSyncResult,
  ExternalDestination,
  FiveMCleanResult,
  ToolsStatus,
  WindowsUpdateInstallResult,
} from "../../shared/hamm.ts";

const run = promisify(execFile);
const system32 = win32.join(process.env.SystemRoot || "C:\\Windows", "System32");
const powershell = win32.join(system32, "WindowsPowerShell", "v1.0", "powershell.exe");

const EXTERNAL_TARGETS: Record<ExternalDestination, string> = {
  updates: "ms-settings:windowsupdate",
  drivers: "ms-settings:windowsupdate-optionalupdates",
  clock: "ms-settings:dateandtime",
};

export async function openExternalDestination(destination: unknown): Promise<void> {
  if (typeof destination !== "string" || !Object.hasOwn(EXTERNAL_TARGETS, destination)) {
    throw new Error("Unknown Windows settings destination.");
  }
  await shell.openExternal(EXTERNAL_TARGETS[destination as ExternalDestination]);
}

async function runPsJson<T>(script: string, timeout?: number): Promise<T> {
  const { stdout } = await run(
    powershell,
    [
      "-NoLogo",
      "-NoProfile",
      "-NonInteractive",
      "-EncodedCommand",
      Buffer.from(script, "utf16le").toString("base64"),
    ],
    {
      cwd: system32,
      windowsHide: true,
      maxBuffer: 512 * 1024,
      ...(timeout ? { timeout } : {}),
    },
  );
  const parsed = JSON.parse(stdout.trim());
  if (parsed && typeof parsed.error === "string") {
    throw new Error(parsed.error);
  }
  return parsed as T;
}

async function folderBytes(dir: string): Promise<number> {
  let total = 0;
  try {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const full = join(dir, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        total += await folderBytes(full);
      } else if (entry.isFile()) {
        const info = await stat(full).catch(() => null);
        if (info) total += info.size;
      }
    }
  } catch {
    // Ignore transient unreadable cache entries.
  }
  return total;
}

async function findFiveMCacheFolders(): Promise<string[]> {
  const local = process.env.LOCALAPPDATA;
  if (!local || !isAbsolute(local)) return [];
  const root = await realpath(local).catch(() => local);
  const relatives = ["cache", join("data", "cache")];
  const found: string[] = [];

  for (const rel of relatives) {
    const candidate = join(root, "FiveM", "FiveM.app", rel);
    try {
      const entry = await lstat(candidate);
      if (
        entry.isDirectory() &&
        !entry.isSymbolicLink() &&
        (await realpath(candidate)).toLowerCase() === candidate.toLowerCase()
      ) {
        found.push(candidate);
      }
    } catch {
      // Missing folder is normal when FiveM is not installed or already cleaned.
    }
  }
  return found;
}

async function isFiveMRunning(): Promise<boolean> {
  if (process.platform !== "win32") return false;
  const { stdout } = await run(win32.join(system32, "tasklist.exe"), ["/FO", "CSV", "/NH"], {
    cwd: system32,
    windowsHide: true,
    timeout: 10_000,
  }).catch(() => ({ stdout: "" }));
  return /^"FiveM[^"]*\.exe"/im.test(stdout);
}

export async function getToolsStatus(): Promise<ToolsStatus> {
  if (process.platform !== "win32") {
    return {
      zone: "UTC",
      softwareUpdates: 0,
      driverUpdates: 0,
      fiveMCacheCount: 0,
      fiveMCacheMb: 0,
      fiveMRunning: false,
    };
  }

  const [cacheFolders, fiveMRunning, sys] = await Promise.all([
    findFiveMCacheFolders(),
    isFiveMRunning(),
    runPsJson<{ zone: string; software: number | null; drivers: number | null }>(
      `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$zone = [TimeZoneInfo]::Local.Id
$software = $null
$drivers = $null
try {
    $session = New-Object -ComObject Microsoft.Update.Session
    $session.ClientApplicationID = 'Hamm'
    $searcher = $session.CreateUpdateSearcher()
    $searcher.Online = $false
    $res = $searcher.Search("IsInstalled=0 and IsHidden=0")
    if ($res.ResultCode -eq 2) {
        $software = 0
        $drivers = 0
        foreach ($u in $res.Updates) {
            if ([string]$u.Type -eq 'Driver' -or $u.DriverClass) { $drivers++ } else { $software++ }
        }
    }
} catch {}
@{ zone = $zone; software = $software; drivers = $drivers } | ConvertTo-Json -Compress
`,
      8_000,
    ).catch(() => ({
      zone: Intl.DateTimeFormat().resolvedOptions().timeZone || "Local",
      software: null,
      drivers: null,
    })),
  ]);

  let totalBytes = 0;
  for (const folder of cacheFolders) {
    totalBytes += await folderBytes(folder);
  }

  return {
    zone: sys.zone,
    softwareUpdates: sys.software,
    driverUpdates: sys.drivers,
    fiveMCacheCount: cacheFolders.length,
    fiveMCacheMb: Math.round(totalBytes / (1024 * 1024)),
    fiveMRunning,
  };
}

export async function installWindowsUpdates(): Promise<WindowsUpdateInstallResult> {
  if (process.platform !== "win32") {
    return { installedCount: 0, restartRequired: false, needsSettingsFallback: false };
  }

  return runPsJson<WindowsUpdateInstallResult>(
    `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
try {
    $session = New-Object -ComObject Microsoft.Update.Session
    $session.ClientApplicationID = 'Hamm'
    $searcher = $session.CreateUpdateSearcher()
    $searcher.Online = $false
    $search = $searcher.Search("IsInstalled=0 and IsHidden=0")
    $ready = New-Object -ComObject Microsoft.Update.UpdateColl
    $needsUi = $false
    foreach ($u in $search.Updates) {
        if ($u.IsDownloaded -and $u.InstallationBehavior -and -not $u.InstallationBehavior.CanRequestUserInput) {
            if (-not $u.EulaAccepted) { $u.AcceptEula() }
            [void]$ready.Add($u)
        } else {
            $needsUi = $true
        }
    }
    if ($ready.Count -eq 0) {
        Start-Process 'ms-settings:windowsupdate'
        @{ installedCount = 0; restartRequired = $false; needsSettingsFallback = $true } | ConvertTo-Json -Compress
        exit
    }
    $installer = $session.CreateUpdateInstaller()
    $installer.Updates = $ready
    $res = $installer.Install()
    @{
        installedCount = [int]$ready.Count
        restartRequired = [bool]$res.RebootRequired
        needsSettingsFallback = $needsUi -or ($res.ResultCode -gt 3)
    } | ConvertTo-Json -Compress
} catch {
    Start-Process 'ms-settings:windowsupdate'
    @{ installedCount = 0; restartRequired = $false; needsSettingsFallback = $true } | ConvertTo-Json -Compress
}
`,
    35_000,
  ).catch(async () => {
    await openExternalDestination("updates").catch(() => undefined);
    return { installedCount: 0, restartRequired: false, needsSettingsFallback: true };
  });
}

export async function cleanFiveMCache(emptyRecycleBin: boolean): Promise<FiveMCleanResult> {
  if (await isFiveMRunning()) {
    throw new Error("Close FiveM before clearing the cache.");
  }

  const folders = await findFiveMCacheFolders();
  let cleanedCount = 0;
  let freedBytes = 0;

  for (const folder of folders) {
    if (await isFiveMRunning()) {
      throw new Error("Close FiveM before clearing the cache.");
    }
    freedBytes += await folderBytes(folder);
    try {
      await shell.trashItem(folder);
      cleanedCount++;
    } catch {
      // Report remaining folders afterward.
    }
  }

  if (emptyRecycleBin && cleanedCount > 0 && process.platform === "win32") {
    await runPsJson<{ ok: boolean }>(
      `
$ErrorActionPreference = 'SilentlyContinue'
Clear-RecycleBin -Force -ErrorAction SilentlyContinue | Out-Null
@{ ok = $true } | ConvertTo-Json -Compress
`,
      20_000,
    ).catch(() => undefined);
  }

  const remaining = await findFiveMCacheFolders();
  return {
    cleanedCount,
    freedMb: Math.round(freedBytes / (1024 * 1024)),
    remainingCount: remaining.length,
  };
}

async function fetchNetworkEpochMs(): Promise<number | null> {
  for (const probe of ["https://www.cloudflare.com/cdn-cgi/trace", "https://github.com"]) {
    try {
      const response = await fetch(probe, {
        method: "HEAD",
        signal: AbortSignal.timeout(2_500),
      });
      const dateHeader = response.headers.get("date");
      if (!dateHeader) continue;
      const parsed = Date.parse(dateHeader);
      if (Number.isFinite(parsed) && parsed > 1_700_000_000_000) {
        return parsed;
      }
    } catch {
      // Try next endpoint or fallback to local NTP.
    }
  }
  return null;
}

export async function syncClock(): Promise<ClockSyncResult> {
  if (process.platform !== "win32") {
    return { zone: "UTC", localTime: new Date().toLocaleTimeString() };
  }

  const networkMs = await fetchNetworkEpochMs();
  if (networkMs !== null) {
    const driftMs = Math.abs(networkMs - Date.now());
    if (driftMs <= 1500) {
      return runPsJson<ClockSyncResult>(
        `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$w32tm = Join-Path ([Environment]::GetFolderPath([Environment+SpecialFolder]::System)) 'w32tm.exe'
Start-Process -FilePath $w32tm -ArgumentList '/resync /nowait' -WindowStyle Hidden -ErrorAction SilentlyContinue | Out-Null
@{
    zone = [TimeZoneInfo]::Local.Id
    localTime = (Get-Date).ToString('HH:mm:ss')
} | ConvertTo-Json -Compress
`,
        5_000,
      );
    }

    return runPsJson<ClockSyncResult>(
      `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$dt = [DateTimeOffset]::FromUnixTimeMilliseconds(${networkMs}).LocalDateTime
Set-Date -Date $dt | Out-Null
$w32tm = Join-Path ([Environment]::GetFolderPath([Environment+SpecialFolder]::System)) 'w32tm.exe'
Start-Process -FilePath $w32tm -ArgumentList '/resync /nowait' -WindowStyle Hidden -ErrorAction SilentlyContinue | Out-Null
@{
    zone = [TimeZoneInfo]::Local.Id
    localTime = (Get-Date).ToString('HH:mm:ss')
} | ConvertTo-Json -Compress
`,
      6_000,
    );
  }

  return runPsJson<ClockSyncResult>(
    `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$svc = Get-Service -Name 'W32Time' -ErrorAction SilentlyContinue
if ($svc -and $svc.Status -ne 'Running') {
    Set-Service -Name 'W32Time' -StartupType Manual -ErrorAction SilentlyContinue
    Start-Service -Name 'W32Time'
}
$w32tm = Join-Path ([Environment]::GetFolderPath([Environment+SpecialFolder]::System)) 'w32tm.exe'
& $w32tm /resync /force | Out-Null
if ($LASTEXITCODE -ne 0) {
    throw 'Windows could not synchronize the clock. Check your time settings.'
}
@{
    zone = [TimeZoneInfo]::Local.Id
    localTime = (Get-Date).ToString('HH:mm:ss')
} | ConvertTo-Json -Compress
`,
    10_000,
  );
}
