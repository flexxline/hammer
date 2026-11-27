export const APPROVED_KBS = ["KB5132061", "KB5070311", "KB5127648"] as const;
export type Kb = (typeof APPROVED_KBS)[number];

export const ipc = {
  system: "hamm:system",
  profile: "hamm:profile",
  check: "hamm:check",
  remove: "hamm:remove",
  restart: "hamm:restart",
  selfUpdateCheck: "hamm:self-update-check",
  selfUpdateInstall: "hamm:self-update-install",
  selfUpdateProgress: "hamm:self-update-progress",
  selfUpdateFusing: "hamm:self-update-fusing",
  launchContext: "hamm:launch-context",
  savePref: "hamm:save-pref",
  rendererReady: "hamm:renderer-ready",
  runtimesScan: "hamm:runtimes-scan",
  runtimesInstall: "hamm:runtimes-install",
  runtimesProgress: "hamm:runtimes-progress",
  toolsStatus: "hamm:tools-status",
  windowsUpdatesInstall: "hamm:windows-updates-install",
  fiveMClean: "hamm:fivem-clean",
  clockSync: "hamm:clock-sync",
  openExternal: "hamm:open-external",
  minimize: "hamm:minimize",
  close: "hamm:close",
  progress: "hamm:inventory-progress",
  closeBlocked: "hamm:close-blocked",
} as const;

export type Architecture = "x86" | "x64";
export type CppFamily = "2010" | "2012" | "2013" | "v14";
export type ExternalDestination = "updates" | "drivers" | "clock";

export interface RuntimeCheck {
  family: CppFamily;
  architecture: Architecture;
  installed: boolean;
}

export interface RuntimesReport {
  cpp: RuntimeCheck[];
  directx: Architecture[];
  missingCount: number;
}

export interface RuntimeProgress {
  label: string;
  current: number;
  total: number;
  percent: number;
}

export interface RuntimeInstallResult {
  report: RuntimesReport;
  installedCount: number;
  failedCount: number;
  restartRequired: boolean;
}

export interface ToolsStatus {
  zone: string;
  softwareUpdates: number | null;
  driverUpdates: number | null;
  fiveMCacheCount: number;
  fiveMCacheMb: number;
  fiveMRunning: boolean;
}

export interface WindowsUpdateInstallResult {
  installedCount: number;
  restartRequired: boolean;
  needsSettingsFallback: boolean;
}

export interface FiveMCleanResult {
  cleanedCount: number;
  freedMb: number;
  remainingCount: number;
}

export interface ClockSyncResult {
  zone: string;
  localTime: string;
}

export interface SelfUpdateInfo {
  available: boolean;
  version?: string;
}

export interface SelfUpdateProgress {
  percent: number;
  downloadedBytes: number;
  totalBytes: number;
}

export interface HardwareProfile {
  cpuThreads: number;
  memoryGb: number;
  packageCount: number;
}

export interface SystemStatus {
  name: string;
  supported: boolean;
  restartPending: boolean;
}

export type UpdateState =
  | "installed"
  | "absent"
  | "superseded"
  | "install-pending"
  | "uninstall-pending"
  | "unavailable";

export interface UpdateStatus {
  kb: Kb;
  state: UpdateState;
}

export interface CheckResult {
  system: SystemStatus;
  updates: UpdateStatus[];
  approval: string | null;
}

export type RemovalState =
  | "removed"
  | "pending-restart"
  | "skipped"
  | "failed"
  | "unverified";

export interface Removal {
  kb: Kb;
  state: RemovalState;
  detail: string;
}

export interface RemovalResult {
  updates: Removal[];
  restartRequired: boolean;
  complete: boolean;
}

export interface LaunchContext {
  handoff: boolean;
  language?: string;
  lastVersion?: string;
  sound?: string;
}

export type Reply<T> = { ok: true; value: T } | { ok: false; error: string };

export interface HammApi {
  system(): Promise<Reply<SystemStatus>>;
  profile(): Promise<Reply<HardwareProfile>>;
  check(): Promise<Reply<CheckResult>>;
  remove(approval: string): Promise<Reply<RemovalResult>>;
  restart(): Promise<Reply<void>>;
  getLaunchContext(): Promise<Reply<LaunchContext>>;
  savePref(key: "language" | "lastVersion" | "sound", value: string): Promise<Reply<void>>;
  notifyRendererReady(): Promise<Reply<void>>;
  checkSelfUpdate(): Promise<Reply<SelfUpdateInfo>>;
  installSelfUpdate(): Promise<Reply<void>>;
  onSelfUpdateProgress(callback: (progress: SelfUpdateProgress) => void): () => void;
  onSelfUpdateFusing(callback: (version: string) => void): () => void;
  scanRuntimes(): Promise<Reply<RuntimesReport>>;
  installMissingRuntimes(): Promise<Reply<RuntimeInstallResult>>;
  onRuntimesProgress(callback: (progress: RuntimeProgress) => void): () => void;
  getToolsStatus(): Promise<Reply<ToolsStatus>>;
  installWindowsUpdates(): Promise<Reply<WindowsUpdateInstallResult>>;
  cleanFiveMCache(emptyRecycleBin: boolean): Promise<Reply<FiveMCleanResult>>;
  syncClock(): Promise<Reply<ClockSyncResult>>;
  openExternal(destination: ExternalDestination): Promise<Reply<void>>;
  minimize(): Promise<Reply<void>>;
  close(): Promise<Reply<void>>;
  onProgress(callback: (stage: number) => void): () => void;
  onCloseBlocked(callback: () => void): () => void;
}
