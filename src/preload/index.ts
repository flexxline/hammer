import { contextBridge, ipcRenderer } from "electron";
import { ipc } from "../shared/hamm";
import type { HammApi, SelfUpdateProgress } from "../shared/hamm";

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
  checkSelfUpdate: () => ipcRenderer.invoke(ipc.selfUpdateCheck),
  installSelfUpdate: () => ipcRenderer.invoke(ipc.selfUpdateInstall),
  onSelfUpdateProgress: (callback) =>
    subscribe(ipc.selfUpdateProgress, (_event, progress) => {
      if (progress && typeof progress === "object") {
        callback(progress as SelfUpdateProgress);
      }
    }),
  minimize: () => ipcRenderer.invoke(ipc.minimize),
  close: () => ipcRenderer.invoke(ipc.close),
  onProgress: (callback) =>
    subscribe(ipc.progress, (_event, stage) => {
      if (typeof stage === "number") callback(stage);
    }),
  onCloseBlocked: (callback) => subscribe(ipc.closeBlocked, () => callback()),
};

contextBridge.exposeInMainWorld("hamm", hamm);
