import { randomUUID } from "node:crypto";
import { APPROVED_KBS } from "../../shared/hamm.ts";
import type {
  CheckResult,
  Kb,
  Removal,
  RemovalResult,
  SystemStatus,
  UpdateStatus,
} from "../../shared/hamm.ts";

export interface WindowsUpdates {
  system(): Promise<SystemStatus>;
  inventory(): Promise<{ system: SystemStatus; updates: UpdateStatus[] }>;
  remove(kbs: readonly Kb[]): Promise<Removal[]>;
  restart(): Promise<void>;
}

export class UpdateController {
  private active: "check" | "remove" | "restart" | null = null;
  private approval: { token: string; kbs: Kb[] } | null = null;
  private restartAllowed = false;

  private readonly windows: WindowsUpdates;

  constructor(windows: WindowsUpdates) {
    this.windows = windows;
  }

  get isServicing(): boolean {
    return this.active === "remove" || this.active === "restart";
  }

  system(): Promise<SystemStatus> {
    return this.windows.system();
  }

  async check(): Promise<CheckResult> {
    if (this.active)
      throw new Error("Another operation is already in progress.");
    this.active = "check";
    this.approval = null;
    try {
      const { system, updates } = await this.windows.inventory();
      const kbs = APPROVED_KBS.filter((kb) =>
        updates.some((item) => item.kb === kb && item.state === "installed"),
      );
      if (system.supported && !system.restartPending && kbs.length) {
        this.approval = { token: randomUUID(), kbs };
      }
      return { system, updates, approval: this.approval?.token ?? null };
    } finally {
      this.active = null;
    }
  }

  async remove(token: string): Promise<RemovalResult> {
    if (this.active)
      throw new Error("Another operation is already in progress.");
    if (!this.approval || this.approval.token !== token) {
      throw new Error("Check for updates again before confirming.");
    }

    const { kbs } = this.approval;
    this.approval = null;
    this.active = "remove";
    try {
      const updates = await this.windows.remove(kbs);
      const restartRequired = updates.some(
        ({ state }) => state === "pending-restart",
      );
      const complete =
        updates.length === kbs.length &&
        kbs.every((kb) =>
          updates.some(
            ({ kb: resultKb, state }) =>
              kb === resultKb &&
              (state === "removed" || state === "pending-restart"),
          ),
        );
      this.restartAllowed ||= restartRequired;
      return { updates, restartRequired, complete };
    } finally {
      this.active = null;
    }
  }

  async restart(): Promise<void> {
    if (this.active)
      throw new Error("Another operation is already in progress.");
    if (!this.restartAllowed)
      throw new Error(
        "There is no verified Hamm operation awaiting a restart.",
      );
    this.active = "restart";
    try {
      await this.windows.restart();
      this.restartAllowed = false;
    } finally {
      this.active = null;
    }
  }
}
