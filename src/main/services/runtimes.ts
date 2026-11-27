import { execFile } from "node:child_process";
import { createWriteStream } from "node:fs";
import { mkdtemp, rm, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, win32 } from "node:path";
import { promisify } from "node:util";
import type {
  Architecture,
  CppFamily,
  RuntimeCheck,
  RuntimeInstallResult,
  RuntimeProgress,
  RuntimesReport,
} from "../../shared/hamm.ts";

const run = promisify(execFile);

export interface RuntimePackageSpec {
  id: string;
  label: string;
  kind: "cpp" | "directx";
  family?: CppFamily;
  architecture?: Architecture;
  url: string;
  args: string[];
}

export const RUNTIME_PACKAGES: readonly RuntimePackageSpec[] = [
  {
    id: "vc-2010-x86",
    label: "Visual C++ 2010 SP1 (x86)",
    kind: "cpp",
    family: "2010",
    architecture: "x86",
    url: "https://download.microsoft.com/download/1/6/5/165255e7-1014-4d0a-b094-b6a430a6bffc/vcredist_x86.exe",
    args: ["/q", "/norestart"],
  },
  {
    id: "vc-2010-x64",
    label: "Visual C++ 2010 SP1 (x64)",
    kind: "cpp",
    family: "2010",
    architecture: "x64",
    url: "https://download.microsoft.com/download/1/6/5/165255e7-1014-4d0a-b094-b6a430a6bffc/vcredist_x64.exe",
    args: ["/q", "/norestart"],
  },
  {
    id: "vc-2012-x86",
    label: "Visual C++ 2012 (x86)",
    kind: "cpp",
    family: "2012",
    architecture: "x86",
    url: "https://download.microsoft.com/download/1/6/B/16B06F60-3B20-4FF2-B699-5E9B7962F9AE/VSU_4/vcredist_x86.exe",
    args: ["/install", "/quiet", "/norestart"],
  },
  {
    id: "vc-2012-x64",
    label: "Visual C++ 2012 (x64)",
    kind: "cpp",
    family: "2012",
    architecture: "x64",
    url: "https://download.microsoft.com/download/1/6/B/16B06F60-3B20-4FF2-B699-5E9B7962F9AE/VSU_4/vcredist_x64.exe",
    args: ["/install", "/quiet", "/norestart"],
  },
  {
    id: "vc-2013-x86",
    label: "Visual C++ 2013 (x86)",
    kind: "cpp",
    family: "2013",
    architecture: "x86",
    url: "https://aka.ms/highdpimfc2013x86enu",
    args: ["/install", "/quiet", "/norestart"],
  },
  {
    id: "vc-2013-x64",
    label: "Visual C++ 2013 (x64)",
    kind: "cpp",
    family: "2013",
    architecture: "x64",
    url: "https://aka.ms/highdpimfc2013x64enu",
    args: ["/install", "/quiet", "/norestart"],
  },
  {
    id: "vc-v14-x86",
    label: "Visual C++ 2015-2022 (x86)",
    kind: "cpp",
    family: "v14",
    architecture: "x86",
    url: "https://aka.ms/vs/17/release/vc_redist.x86.exe",
    args: ["/install", "/quiet", "/norestart"],
  },
  {
    id: "vc-v14-x64",
    label: "Visual C++ 2015-2022 (x64)",
    kind: "cpp",
    family: "v14",
    architecture: "x64",
    url: "https://aka.ms/vs/17/release/vc_redist.x64.exe",
    args: ["/install", "/quiet", "/norestart"],
  },
  {
    id: "directx-web",
    label: "DirectX End-User Runtime",
    kind: "directx",
    url: "https://download.microsoft.com/download/1/7/1/1718CCC4-6315-4D8E-9543-8E28A4E18C4C/dxwebsetup.exe",
    args: ["/Q"],
  },
];

const ALLOWED_MICROSOFT_HOSTS = new Set([
  "aka.ms",
  "download.microsoft.com",
  "download.visualstudio.microsoft.com",
]);

export function isTrustedMicrosoftUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "https:" && ALLOWED_MICROSOFT_HOSTS.has(parsed.hostname);
  } catch {
    return false;
  }
}

export function missingRuntimePackages(report: {
  cpp: RuntimeCheck[];
  directx: Architecture[];
}): RuntimePackageSpec[] {
  const missing: RuntimePackageSpec[] = [];
  for (const pkg of RUNTIME_PACKAGES) {
    if (pkg.kind === "cpp") {
      const found = report.cpp.some(
        (item) =>
          item.family === pkg.family &&
          item.architecture === pkg.architecture &&
          item.installed,
      );
      if (!found) missing.push(pkg);
    } else if (report.directx.length < 2) {
      missing.push(pkg);
    }
  }
  return missing;
}

export async function downloadTrustedMicrosoftInstaller(
  url: string,
  destinationPath: string,
  maxRedirects = 5,
): Promise<void> {
  let current = url;
  for (let step = 0; step <= maxRedirects; step++) {
    if (!isTrustedMicrosoftUrl(current)) {
      throw new Error("Microsoft installer redirected to an unsupported address.");
    }
    const response = await fetch(current, {
      redirect: "manual",
      signal: AbortSignal.timeout(90_000),
      headers: { "User-Agent": "Hamm-Runtime-Installer" },
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) throw new Error("Microsoft redirect missing target location.");
      current = new URL(location, current).href;
      continue;
    }
    if (!response.ok || !response.body) {
      throw new Error(`Microsoft download failed (HTTP ${response.status}).`);
    }

    const out = createWriteStream(destinationPath);
    try {
      const reader = response.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value) continue;
        await new Promise<void>((resolve, reject) => {
          out.write(value, (err) => (err ? reject(err) : resolve()));
        });
      }
      await new Promise<void>((resolve, reject) => {
        out.end((err?: Error | null) => (err ? reject(err) : resolve()));
      });
      return;
    } catch (error) {
      out.destroy();
      await unlink(destinationPath).catch(() => undefined);
      throw error;
    }
  }
  throw new Error("Too many redirects while downloading Microsoft installer.");
}

async function runPsJson<T>(script: string, timeout?: number): Promise<T> {
  const system32 = win32.join(process.env.SystemRoot || "C:\\Windows", "System32");
  const powershell = win32.join(system32, "WindowsPowerShell", "v1.0", "powershell.exe");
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

export async function scanRuntimes(): Promise<RuntimesReport> {
  if (process.platform !== "win32") {
    return { cpp: [], directx: ["x86", "x64"], missingCount: 0 };
  }

  const raw = await runPsJson<{ cpp: RuntimeCheck[]; directx: Architecture[] }>(
    `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$windows = [Environment]::GetFolderPath([Environment+SpecialFolder]::Windows)
$architectures = @('x86', 'x64')
$families = @('2010', '2012', '2013', 'v14')
$cpp = foreach ($arch in $architectures) {
    $view = if ($arch -eq 'x86') { 'Registry32' } else { 'Registry64' }
    $hive = [Microsoft.Win32.RegistryKey]::OpenBaseKey('LocalMachine', $view)
    try {
        $uninstall = $hive.OpenSubKey('SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall')
        $names = @(if ($uninstall) {
            try {
                foreach ($name in $uninstall.GetSubKeyNames()) {
                    $entry = $uninstall.OpenSubKey($name)
                    if ($entry) { try { $entry.GetValue('DisplayName') } finally { $entry.Dispose() } }
                }
            } finally { $uninstall.Dispose() }
        })
        foreach ($family in $families) {
            $pattern = if ($family -eq 'v14') {
                "Visual C\\+\\+ 20(?:15|17|19|22|26).*(?:\\($arch\\)|\\b$arch\\b)"
            } else { "Visual C\\+\\+ $family.*(?:\\($arch\\)|\\b$arch\\b)" }
            $present = @($names -match $pattern).Count -gt 0
            if ($family -eq 'v14') {
                $runtime = $hive.OpenSubKey("SOFTWARE\\Microsoft\\VisualStudio\\14.0\\VC\\Runtimes\\$arch")
                if ($runtime) { try { $present = $present -or ($runtime.GetValue('Installed') -eq 1) } finally { $runtime.Dispose() } }
            }
            @{ family = $family; architecture = $arch; installed = $present }
        }
    } finally { $hive.Dispose() }
}
$directx = @(
    if (Test-Path -LiteralPath (Join-Path $windows 'SysWOW64\\D3DCompiler_43.dll') -PathType Leaf) { 'x86' }
    if (Test-Path -LiteralPath (Join-Path $windows 'System32\\D3DCompiler_43.dll') -PathType Leaf) { 'x64' }
)
@{ cpp = @($cpp); directx = @($directx) } | ConvertTo-Json -Depth 4 -Compress
`,
    30_000,
  );

  const missingCount = missingRuntimePackages(raw).length;
  return { ...raw, missingCount };
}

export async function installMissingRuntimes(
  onProgress: (progress: RuntimeProgress) => void,
): Promise<RuntimeInstallResult> {
  let report = await scanRuntimes();
  const plan = missingRuntimePackages(report);
  if (plan.length === 0) {
    return { report, installedCount: 0, failedCount: 0, restartRequired: false };
  }

  const workDir = await mkdtemp(join(tmpdir(), "hamm-runtimes-"));
  let installedCount = 0;
  let failedCount = 0;
  let restartRequired = false;

  try {
    for (let i = 0; i < plan.length; i++) {
      const pkg = plan[i];
      onProgress({
        label: pkg.label,
        current: i + 1,
        total: plan.length,
        percent: Math.max(5, Math.round((i / plan.length) * 100)),
      });

      const filePath = join(workDir, `${pkg.id}.exe`);
      try {
        await downloadTrustedMicrosoftInstaller(pkg.url, filePath);
        const safePath = filePath.replaceAll("'", "''");
        const argsLiteral = pkg.args.map((a) => `'${a}'`).join(",");
        const result = await runPsJson<{ exitCode?: number; error?: string }>(`
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$file = '${safePath}'
$sig = Get-AuthenticodeSignature -LiteralPath $file
if ($sig.Status -ne 'Valid' -or $sig.SignerCertificate.GetNameInfo('SimpleName', $false) -ne 'Microsoft Corporation') {
    @{ error = 'Microsoft signature verification failed.' } | ConvertTo-Json -Compress
    exit
}
$proc = Start-Process -FilePath $file -WorkingDirectory (Split-Path -LiteralPath $file) -ArgumentList @(${argsLiteral}) -Wait -WindowStyle Hidden -PassThru
@{ exitCode = [int]$proc.ExitCode } | ConvertTo-Json -Compress
`,
          120_000,
        );
        const code = result.exitCode ?? 0;
        if (code === 3010 || code === 1641) {
          restartRequired = true;
          installedCount++;
        } else if (code === 0 || code === 1638 || code === 5100) {
          // 1638 / 5100 means a newer version of the same runtime is already installed.
          installedCount++;
        } else {
          failedCount++;
        }
      } catch {
        failedCount++;
      } finally {
        await unlink(filePath).catch(() => undefined);
      }

      onProgress({
        label: pkg.label,
        current: i + 1,
        total: plan.length,
        percent: Math.round(((i + 1) / plan.length) * 100),
      });
    }

    report = await scanRuntimes();
    return { report, installedCount, failedCount, restartRequired };
  } finally {
    await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
  }
}
