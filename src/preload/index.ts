import { contextBridge, ipcRenderer } from "electron";
import { ipc } from "../shared/hamm";
import type {
  HammApi,
  RuntimeProgress,
  SelfUpdateProgress,
} from "../shared/hamm";

function subscribe(channel: string, listener: (...args: unknown[]) => void) {
  ipcRenderer.on(channel, listener);
  return () => {
    ipcRenderer.removeListener(channel, listener);
  };
}

const hamm: HammApi = {
  system: () => ipcRenderer.invoke(ipc.system),
  profile: () => ipcRenderer.invoke(ipc.profile),
  check: () => ipcRenderer.invoke(ipc.check),
  remove: (approval) => ipcRenderer.invoke(ipc.remove, approval),
  restart: () => ipcRenderer.invoke(ipc.restart),
  getLaunchContext: () => ipcRenderer.invoke(ipc.launchContext),
  savePref: (key, value) => ipcRenderer.invoke(ipc.savePref, key, value),
  notifyRendererReady: () => ipcRenderer.invoke(ipc.rendererReady),
  checkSelfUpdate: () => ipcRenderer.invoke(ipc.selfUpdateCheck),
  installSelfUpdate: () => ipcRenderer.invoke(ipc.selfUpdateInstall),
  onSelfUpdateProgress: (callback) =>
    subscribe(ipc.selfUpdateProgress, (_event, progress) => {
      if (progress && typeof progress === "object") {
        callback(progress as SelfUpdateProgress);
      }
    }),
  onSelfUpdateFusing: (callback) =>
    subscribe(ipc.selfUpdateFusing, (_event, nextVersion) => {
      if (typeof nextVersion === "string") callback(nextVersion);
    }),
  scanRuntimes: () => ipcRenderer.invoke(ipc.runtimesScan),
  installMissingRuntimes: () => ipcRenderer.invoke(ipc.runtimesInstall),
  onRuntimesProgress: (callback) =>
    subscribe(ipc.runtimesProgress, (_event, progress) => {
      if (progress && typeof progress === "object") {
        callback(progress as RuntimeProgress);
      }
    }),
  getToolsStatus: () => ipcRenderer.invoke(ipc.toolsStatus),
  installWindowsUpdates: () => ipcRenderer.invoke(ipc.windowsUpdatesInstall),
  cleanFiveMCache: (emptyRecycleBin) => ipcRenderer.invoke(ipc.fiveMClean, emptyRecycleBin),
  syncClock: () => ipcRenderer.invoke(ipc.clockSync),
  openExternal: (destination) => ipcRenderer.invoke(ipc.openExternal, destination),
  minimize: () => ipcRenderer.invoke(ipc.minimize),
  close: () => ipcRenderer.invoke(ipc.close),
  onProgress: (callback) =>
    subscribe(ipc.progress, (_event, stage) => {
      if (typeof stage === "number") callback(stage);
    }),
  onCloseBlocked: (callback) => subscribe(ipc.closeBlocked, () => callback()),
};

contextBridge.exposeInMainWorld("hamm", hamm);
