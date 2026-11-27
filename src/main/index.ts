import { app, BrowserWindow, ipcMain, Menu, session } from "electron";
import { execFile, spawn } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { copyFile } from "node:fs/promises";
import { cpus, tmpdir, totalmem } from "node:os";
import { join, win32 } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import icon from "../../build/icon.png?asset";
import { ipc } from "../shared/hamm";
import type { HardwareProfile, LaunchContext, Reply } from "../shared/hamm";
import {
  PortableUpdater,
  buildPortableCleanupScript,
  buildPortableSwapScript,
  spawnDetachedPowerShell,
} from "./services/portable-updater";
import { installMissingRuntimes, scanRuntimes } from "./services/runtimes";
import {
  cleanFiveMCache,
  getToolsStatus,
  installWindowsUpdates,
  openExternalDestination,
  syncClock,
} from "./services/system-tools";
import { UpdateController } from "./services/update-controller";
import { createWindowsUpdates } from "./services/windows-updates";

const runFile = promisify(execFile);
const appId = "app.hamm.desktop";
const mainPage = join(__dirname, "../renderer/index.html");
const rendererUrl =
  !app.isPackaged && process.env.ELECTRON_RENDERER_URL
    ? new URL(process.env.ELECTRON_RENDERER_URL).href
    : pathToFileURL(mainPage).href;

const handoffOldPid = Number.parseInt(process.env.HAMM_HANDOFF_OLD_PID ?? "", 10);
const isHandoffArrival = Number.isFinite(handoffOldPid) && handoffOldPid > 0;
const handoffTargetExe = process.env.HAMM_HANDOFF_TARGET_EXE;
const handoffStagingExe = process.env.HAMM_HANDOFF_STAGING_EXE;
const handoffSignalPath = process.env.HAMM_HANDOFF_SIGNAL;
const handoffBoundsRaw = process.env.HAMM_HANDOFF_BOUNDS;
const effectivePortableExe = handoffTargetExe || process.env.PORTABLE_EXECUTABLE_FILE;
const handoffUserData = isHandoffArrival
  ? join(tmpdir(), `hamm-handoff-profile-${process.pid}`)
  : null;
if (handoffUserData) {
  app.setPath("userData", handoffUserData);
}

const prefsPath = join(app.getPath("appData"), "hamm-prefs.json");
let mainWindow: BrowserWindow | null = null;
let servicingTools = false;
let allowForceQuit = false;
let handoffInstallComplete = !isHandoffArrival;
let resolveRendererReady: (() => void) | null = null;

function readPrefs(): { language?: string; lastVersion?: string; sound?: string } {
  try {
    if (!existsSync(prefsPath)) return {};
    const parsed = JSON.parse(readFileSync(prefsPath, "utf8")) as Record<string, unknown>;
    return {
      ...(typeof parsed.language === "string" ? { language: parsed.language } : {}),
      ...(typeof parsed.lastVersion === "string" ? { lastVersion: parsed.lastVersion } : {}),
      ...(typeof parsed.sound === "string" ? { sound: parsed.sound } : {}),
    };
  } catch {
    return {};
  }
}

function writePref(key: "language" | "lastVersion" | "sound", value: string): void {
  const current = readPrefs();
  current[key] = value;
  try {
    writeFileSync(prefsPath, JSON.stringify(current, null, 2), "utf8");
  } catch {
    // Ignore preference persistence errors in restricted profiles.
  }
}

function animateWindowOpacity(
  win: BrowserWindow,
  from: number,
  to: number,
  durationMs: number,
): Promise<void> {
  return new Promise((resolve) => {
    if (win.isDestroyed()) {
      resolve();
      return;
    }
    const start = Date.now();
    const timer = setInterval(() => {
      if (win.isDestroyed()) {
        clearInterval(timer);
        resolve();
        return;
      }
      const raw = Math.min(1, (Date.now() - start) / Math.max(1, durationMs));
      const eased = 1 - Math.pow(1 - raw, 3);
      win.setOpacity(from + (to - from) * eased);
      if (raw >= 1) {
        clearInterval(timer);
        resolve();
      }
    }, 16);
  });
}

function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function installTargetFromHandoff(
  oldPid: number,
  stagingExe: string,
  targetExe: string,
): Promise<void> {
  try {
    const waitDeadline = Date.now() + 10_000;
    while (Date.now() < waitDeadline && isProcessAlive(oldPid)) {
      await new Promise((r) => setTimeout(r, 100));
    }
    await new Promise((r) => setTimeout(r, 250));
    for (let attempt = 0; attempt < 40; attempt++) {
      try {
        await copyFile(stagingExe, targetExe);
        handoffInstallComplete = true;
        return;
      } catch {
        await new Promise((r) => setTimeout(r, 250));
      }
    }
  } catch {
    // Cleanup fallback on quit will ensure replacement if file remained locked.
  }
}

const controller = new UpdateController(
  createWindowsUpdates((stage) => {
    mainWindow?.webContents.send(ipc.progress, stage);
  }),
);

const updater = new PortableUpdater({
  currentVersion: app.getVersion(),
  portableExe: effectivePortableExe,
  isPackaged: app.isPackaged,
  onProgress: (progress) => {
    mainWindow?.webContents.send(ipc.selfUpdateProgress, progress);
  },
  onBeginFusing: (nextVersion) => {
    mainWindow?.webContents.send(ipc.selfUpdateFusing, nextVersion);
  },
  launchHandoff: async ({ stagingPath, targetExe, signalPath }) => {
    const bounds = mainWindow && !mainWindow.isDestroyed() ? mainWindow.getBounds() : null;
    const child = spawn(stagingPath, [], {
      detached: true,
      stdio: "ignore",
      windowsHide: false,
      env: {
        ...process.env,
        HAMM_HANDOFF_OLD_PID: String(process.pid),
        HAMM_HANDOFF_TARGET_EXE: targetExe,
        HAMM_HANDOFF_STAGING_EXE: stagingPath,
        HAMM_HANDOFF_SIGNAL: signalPath,
        HAMM_HANDOFF_BOUNDS: JSON.stringify(bounds),
      },
    });
    let spawnFailed = false;
    child.once("error", () => {
      spawnFailed = true;
    });
    child.unref();

    const deadline = Date.now() + 12_000;
    while (Date.now() < deadline && !spawnFailed) {
      if (existsSync(signalPath)) return true;
      await new Promise((r) => setTimeout(r, 35));
    }
    return !spawnFailed && existsSync(signalPath);
  },
  onQuit: (fused) => {
    allowForceQuit = true;
    const finishQuit = () => {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.destroy();
      app.quit();
      setTimeout(() => app.exit(0), 200).unref();
    };
    if (fused && mainWindow && !mainWindow.isDestroyed()) {
      void animateWindowOpacity(mainWindow, 1, 0, 260).then(finishQuit);
    } else {
      finishQuit();
    }
  },
});

async function withToolsLock<T>(action: () => Promise<T>): Promise<T> {
  if (servicingTools) throw new Error("Another operation is already in progress.");
  servicingTools = true;
  try {
    return await action();
  } finally {
    servicingTools = false;
  }
}

async function readHardwareProfile(): Promise<HardwareProfile> {
  const cpuThreads = Math.max(1, cpus().length);
  const memoryGb = Math.max(1, Math.round(totalmem() / (1024 * 1024 * 1024)));
  let packageCount = 120;

  if (process.platform === "win32") {
    try {
      const system32 = win32.join(process.env.SystemRoot || "C:\\Windows", "System32");
      const powershell = win32.join(system32, "WindowsPowerShell", "v1.0", "powershell.exe");
      const cmd =
        "$cbs = 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Component Based Servicing\\Packages'; " +
        "if (Test-Path -LiteralPath $cbs) { (Get-ChildItem -LiteralPath $cbs).Count } else { 120 }";
      const { stdout } = await runFile(
        powershell,
        ["-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(cmd, "utf16le").toString("base64")],
        { cwd: system32, windowsHide: true, timeout: 10_000 },
      );
      const parsed = Number.parseInt(stdout.trim(), 10);
      if (Number.isFinite(parsed) && parsed > 0) packageCount = parsed;
    } catch {
      // Keep fallback count when registry query is unavailable.
    }
  }

  return { cpuThreads, memoryGb, packageCount };
}

function isMainPage(url: string): boolean {
  return url === rendererUrl;
}

function register<T>(
  channel: string,
  count: number,
  handler: (args: unknown[]) => Promise<T>,
) {
  ipcMain.handle(
    channel,
    async (event, ...args: unknown[]): Promise<Reply<T>> => {
      const frame = event.senderFrame;
      if (
        event.sender !== mainWindow?.webContents ||
        !frame ||
        frame.parent ||
        !isMainPage(frame.url) ||
        args.length !== count
      ) {
        return { ok: false, error: "Invalid request." };
      }

      try {
        return { ok: true, value: await handler(args) };
      } catch (error) {
        return {
          ok: false,
          error:
            error instanceof Error
              ? error.message
              : "Windows returned an unexpected error.",
        };
      }
    },
  );
}

function parseHandoffPosition(): { x?: number; y?: number } {
  if (!isHandoffArrival || !handoffBoundsRaw) return {};
  try {
    const parsed = JSON.parse(handoffBoundsRaw) as { x?: unknown; y?: unknown } | null;
    if (parsed && typeof parsed.x === "number" && typeof parsed.y === "number") {
      return { x: Math.round(parsed.x), y: Math.round(parsed.y) };
    }
  } catch {
    // Ignore malformed bounds and let Electron center window.
  }
  return {};
}

function showMainWindow() {
  const rendererPainted = new Promise<void>((resolve) => {
    resolveRendererReady = resolve;
    setTimeout(resolve, 900).unref();
  });
  const pos = parseHandoffPosition();
  const window = new BrowserWindow({
    title: "Hamm",
    width: 660,
    height: 660,
    ...pos,
    resizable: false,
    backgroundColor: "#000000",
    frame: false,
    maximizable: false,
    icon,
    show: false,
    opacity: isHandoffArrival ? 0 : 1,
    webPreferences: {
      preload: join(__dirname, "../preload/index.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: !app.isPackaged,
    },
  });

  mainWindow = window;
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event, url) => {
    if (!isMainPage(url)) event.preventDefault();
  });
  window.webContents.on("will-redirect", (event) => event.preventDefault());
  window.on("close", (event) => {
    if (allowForceQuit) return;
    if (!controller.isServicing && !updater.isUpdating && !servicingTools) return;
    event.preventDefault();
    window.webContents.send(ipc.closeBlocked);
  });
  window.on("closed", () => {
    mainWindow = null;
  });
  window.once("ready-to-show", () => {
    if (!isHandoffArrival) {
      window.show();
      return;
    }
    void rendererPainted.then(async () => {
      if (window.isDestroyed()) return;
      window.setAlwaysOnTop(true);
      window.setOpacity(0);
      window.show();
      if (handoffSignalPath) {
        try {
          writeFileSync(handoffSignalPath, "ready", "utf8");
        } catch {
          // Ignore signal write errors.
        }
      }
      await animateWindowOpacity(window, 0, 1, 320);
      if (!window.isDestroyed()) {
        window.setOpacity(1);
        window.setAlwaysOnTop(false);
        window.focus();
      }
    });
  });
  void window.loadURL(rendererUrl);
}

const hasInstanceLock = isHandoffArrival || app.requestSingleInstanceLock();
if (!hasInstanceLock) {
  app.quit();
} else {
  app.setAppUserModelId(appId);
  app.on("second-instance", () => {
    if (mainWindow?.isMinimized()) mainWindow.restore();
    mainWindow?.focus();
  });
  app.on("window-all-closed", () => app.quit());
  app.on("will-quit", () => {
    if (!isHandoffArrival) return;
    if (!handoffInstallComplete && handoffStagingExe && handoffTargetExe) {
      const swapOnly = buildPortableSwapScript(
        handoffOldPid,
        handoffStagingExe,
        handoffTargetExe,
        false,
      );
      const cleanOthers = buildPortableCleanupScript(process.pid, [
        handoffSignalPath ?? "",
        handoffUserData ?? "",
      ]);
      spawnDetachedPowerShell(`${swapOnly}\n${cleanOthers}`);
      return;
    }
    const toRemove = [
      handoffStagingExe ?? "",
      handoffSignalPath ?? "",
      handoffUserData ?? "",
    ].filter(Boolean);
    if (toRemove.length > 0) {
      spawnDetachedPowerShell(buildPortableCleanupScript(process.pid, toRemove));
    }
  });
  void app.whenReady().then(() => {
    if (isHandoffArrival && handoffStagingExe && handoffTargetExe) {
      void installTargetFromHandoff(handoffOldPid, handoffStagingExe, handoffTargetExe);
    }
    Menu.setApplicationMenu(null);
    session.defaultSession.setPermissionRequestHandler(
      (_contents, _permission, callback) => callback(false),
    );
    session.defaultSession.setPermissionCheckHandler(() => false);
    register(ipc.launchContext, 0, async (): Promise<LaunchContext> => ({
      handoff: isHandoffArrival,
      ...readPrefs(),
    }));
    register(ipc.savePref, 2, async ([key, value]) => {
      if ((key === "language" || key === "lastVersion" || key === "sound") && typeof value === "string") {
        writePref(key, value);
      }
    });
    register(ipc.rendererReady, 0, async () => {
      resolveRendererReady?.();
      resolveRendererReady = null;
    });
    register(ipc.system, 0, () => controller.system());
    register(ipc.profile, 0, readHardwareProfile);
    register(ipc.check, 0, () => controller.check());
    register(ipc.remove, 1, ([approval]) => {
      if (typeof approval !== "string" || !approval) {
        throw new Error("Check for updates again before confirming.");
      }
      return controller.remove(approval);
    });
    register(ipc.restart, 0, () => controller.restart());
    register(ipc.selfUpdateCheck, 0, () => updater.check());
    register(ipc.selfUpdateInstall, 0, () => updater.install());
    register(ipc.runtimesScan, 0, scanRuntimes);
    register(ipc.runtimesInstall, 0, () =>
      withToolsLock(() =>
        installMissingRuntimes((progress) => {
          mainWindow?.webContents.send(ipc.runtimesProgress, progress);
        }),
      ),
    );
    register(ipc.toolsStatus, 0, getToolsStatus);
    register(ipc.windowsUpdatesInstall, 0, () => withToolsLock(installWindowsUpdates));
    register(ipc.fiveMClean, 1, ([emptyBin]) =>
      withToolsLock(() => cleanFiveMCache(Boolean(emptyBin))),
    );
    register(ipc.clockSync, 0, () => withToolsLock(syncClock));
    register(ipc.openExternal, 1, ([dest]) => openExternalDestination(dest));
    register(ipc.minimize, 0, async () => {
      mainWindow?.minimize();
    });
    register(ipc.close, 0, async () => {
      mainWindow?.close();
    });
    showMainWindow();
  });
}
