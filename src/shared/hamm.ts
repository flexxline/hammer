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
  minimize: "hamm:minimize",
  close: "hamm:close",
  progress: "hamm:inventory-progress",
  closeBlocked: "hamm:close-blocked",
} as const;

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

export type Reply<T> = { ok: true; value: T } | { ok: false; error: string };

export interface HammApi {
  system(): Promise<Reply<SystemStatus>>;
  profile(): Promise<Reply<HardwareProfile>>;
  check(): Promise<Reply<CheckResult>>;
  remove(approval: string): Promise<Reply<RemovalResult>>;
  restart(): Promise<Reply<void>>;
  checkSelfUpdate(): Promise<Reply<SelfUpdateInfo>>;
  installSelfUpdate(): Promise<Reply<void>>;
  onSelfUpdateProgress(callback: (progress: SelfUpdateProgress) => void): () => void;
  minimize(): Promise<Reply<void>>;
  close(): Promise<Reply<void>>;
  onProgress(callback: (stage: number) => void): () => void;
  onCloseBlocked(callback: () => void): () => void;
}
