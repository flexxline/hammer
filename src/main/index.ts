import { app, BrowserWindow, ipcMain, Menu, session } from "electron";
import { execFile } from "node:child_process";
import { cpus, totalmem } from "node:os";
import { join, win32 } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import icon from "../../build/icon.png?asset";
import { ipc } from "../shared/hamm";
import type { HardwareProfile, Reply } from "../shared/hamm";
import { PortableUpdater } from "./services/portable-updater";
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
let mainWindow: BrowserWindow | null = null;
let servicingTools = false;
let allowForceQuit = false;

const controller = new UpdateController(
  createWindowsUpdates((stage) => {
    mainWindow?.webContents.send(ipc.progress, stage);
  }),
);

const updater = new PortableUpdater({
  currentVersion: app.getVersion(),
  portableExe: process.env.PORTABLE_EXECUTABLE_FILE,
  isPackaged: app.isPackaged,
  onProgress: (progress) => {
    mainWindow?.webContents.send(ipc.selfUpdateProgress, progress);
  },
  onQuit: () => {
    allowForceQuit = true;
    mainWindow?.destroy();
    app.quit();
    setTimeout(() => app.exit(0), 250).unref();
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

function showMainWindow() {
  const window = new BrowserWindow({
    title: "Hamm",
    width: 660,
    height: 660,
    resizable: false,
    backgroundColor: "#000000",
    frame: false,
    maximizable: false,
    icon,
    show: false,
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
  window.once("ready-to-show", () => window.show());
  void window.loadURL(rendererUrl);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.setAppUserModelId(appId);
  app.on("second-instance", () => {
    if (mainWindow?.isMinimized()) mainWindow.restore();
    mainWindow?.focus();
  });
  app.on("window-all-closed", () => app.quit());
  void app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    session.defaultSession.setPermissionRequestHandler(
      (_contents, _permission, callback) => callback(false),
    );
    session.defaultSession.setPermissionCheckHandler(() => false);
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
