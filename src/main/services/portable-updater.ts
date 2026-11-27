import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, win32 } from "node:path";
import type { SelfUpdateInfo, SelfUpdateProgress } from "../../shared/hamm.ts";

export const REPO_OWNER = "flexxline";
export const REPO_NAME = "hammer";
export const MANIFEST_URL = `https://github.com/${REPO_OWNER}/${REPO_NAME}/releases/latest/download/latest-portable.json`;

export interface PortableManifest {
  version: string;
  url: string;
  sha256: string;
}

const ALLOWED_ASSET_HOSTS = new Set([
  "github.com",
  "objects.githubusercontent.com",
  "release-assets.githubusercontent.com",
  "github-releases.githubusercontent.com",
]);

export function isNewerVersion(remote: string, current: string): boolean {
  const parse = (v: string) =>
    v
      .trim()
      .replace(/^v/i, "")
      .split("-")[0]
      .split(".")
      .map((n) => Number.parseInt(n, 10));
  const a = parse(remote);
  const b = parse(current);
  if (a.some((n) => !Number.isFinite(n)) || b.some((n) => !Number.isFinite(n))) {
    return false;
  }
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    if (av !== bv) return av > bv;
  }
  return false;
}

export function isAllowedDownloadUrl(rawUrl: string, allowAnyRepoUrl = false): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    if (parsed.hostname === "github.com") {
      return (
        allowAnyRepoUrl ||
        parsed.pathname.startsWith(`/${REPO_OWNER}/${REPO_NAME}/releases/`)
      );
    }
    return ALLOWED_ASSET_HOSTS.has(parsed.hostname);
  } catch {
    return false;
  }
}

export function validateManifest(value: unknown): PortableManifest | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const obj = value as Record<string, unknown>;
  if (
    typeof obj.version !== "string" ||
    typeof obj.url !== "string" ||
    typeof obj.sha256 !== "string"
  ) {
    return null;
  }
  if (!/^[a-f0-9]{64}$/i.test(obj.sha256)) return null;
  if (!isAllowedDownloadUrl(obj.url)) return null;
  return {
    version: obj.version.trim().replace(/^v/i, ""),
    url: obj.url,
    sha256: obj.sha256.toLowerCase(),
  };
}

async function fetchWithValidatedRedirects(
  url: string,
  timeoutMs: number,
  maxRedirects = 5,
): Promise<Response> {
  let current = url;
  for (let step = 0; step <= maxRedirects; step++) {
    if (!isAllowedDownloadUrl(current)) {
      throw new Error("Update source redirected to an unsupported host.");
    }
    const response = await fetch(current, {
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
      headers: { "User-Agent": "Hamm-Portable-Updater" },
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) throw new Error("Update redirect missing destination.");
      current = new URL(location, current).href;
      continue;
    }
    return response;
  }
  throw new Error("Too many update redirects.");
}

export class PortableUpdater {
  private pending: PortableManifest | null = null;
  private installing = false;
  private readonly currentVersion: string;
  private readonly portableExe: string | undefined;
  private readonly isPackaged: boolean;
  private readonly onProgress: (progress: SelfUpdateProgress) => void;
  private readonly onQuit: () => void;

  constructor(options: {
    currentVersion: string;
    portableExe: string | undefined;
    isPackaged: boolean;
    onProgress: (progress: SelfUpdateProgress) => void;
    onQuit: () => void;
  }) {
    this.currentVersion = options.currentVersion;
    this.portableExe = options.portableExe;
    this.isPackaged = options.isPackaged;
    this.onProgress = options.onProgress;
    this.onQuit = options.onQuit;
  }

  get isUpdating(): boolean {
    return this.installing;
  }

  async check(): Promise<SelfUpdateInfo> {
    if (!this.isPackaged || !this.portableExe || process.platform !== "win32") {
      return { available: false };
    }
    try {
      const response = await fetchWithValidatedRedirects(MANIFEST_URL, 5_000);
      if (!response.ok) return { available: false };
      const manifest = validateManifest(await response.json());
      if (!manifest || !isNewerVersion(manifest.version, this.currentVersion)) {
        return { available: false };
      }
      this.pending = manifest;
      return { available: true, version: manifest.version };
    } catch {
      return { available: false };
    }
  }

  async install(): Promise<void> {
    if (this.installing) throw new Error("An update is already downloading.");
    if (!this.pending || !this.portableExe) {
      throw new Error("No pending update is available.");
    }

    const manifest = this.pending;
    const targetExe = this.portableExe;
    const stagingPath = join(
      tmpdir(),
      `Hamm-update-${manifest.version}-${process.pid}.exe`,
    );

    this.installing = true;
    try {
      const response = await fetchWithValidatedRedirects(manifest.url, 180_000);
      if (!response.ok || !response.body) {
        throw new Error(`Update download failed (HTTP ${response.status}).`);
      }

      const totalBytes = Number.parseInt(
        response.headers.get("content-length") ?? "0",
        10,
      );
      const hash = createHash("sha256");
      const file = createWriteStream(stagingPath);
      let downloadedBytes = 0;

      try {
        const reader = response.body.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!value) continue;
          hash.update(value);
          downloadedBytes += value.byteLength;
          await new Promise<void>((resolve, reject) => {
            file.write(value, (err) => (err ? reject(err) : resolve()));
          });
          const percent =
            totalBytes > 0
              ? Math.min(100, Math.round((downloadedBytes / totalBytes) * 100))
              : 0;
          this.onProgress({ percent, downloadedBytes, totalBytes });
        }
        await new Promise<void>((resolve, reject) => {
          file.end((err?: Error | null) => (err ? reject(err) : resolve()));
        });
      } catch (error) {
        file.destroy();
        await unlink(stagingPath).catch(() => undefined);
        throw error;
      }

      const digest = hash.digest("hex").toLowerCase();
      if (digest !== manifest.sha256) {
        await unlink(stagingPath).catch(() => undefined);
        throw new Error("Update integrity verification failed (SHA-256 mismatch).");
      }

      const psQuote = (p: string) => p.replaceAll("'", "''");
      const script = [
        `Wait-Process -Id ${process.pid} -ErrorAction SilentlyContinue`,
        "Start-Sleep -Milliseconds 350",
        `$src = '${psQuote(stagingPath)}'`,
        `$dst = '${psQuote(targetExe)}'`,
        "Copy-Item -LiteralPath $src -Destination $dst -Force",
        "Remove-Item -LiteralPath $src -Force -ErrorAction SilentlyContinue",
        "Start-Process -FilePath $dst",
      ].join("\n");

      const system32 = win32.join(
        process.env.SystemRoot || "C:\\Windows",
        "System32",
      );
      const powershell = win32.join(
        system32,
        "WindowsPowerShell",
        "v1.0",
        "powershell.exe",
      );
      const child = spawn(
        powershell,
        [
          "-NoLogo",
          "-NoProfile",
          "-NonInteractive",
          "-WindowStyle",
          "Hidden",
          "-EncodedCommand",
          Buffer.from(script, "utf16le").toString("base64"),
        ],
        { cwd: system32, detached: true, stdio: "ignore", windowsHide: true },
      );
      child.unref();
      this.pending = null;
      this.onQuit();
    } finally {
      this.installing = false;
    }
  }
}
