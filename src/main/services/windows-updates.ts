import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { win32 } from "node:path";
import { promisify } from "node:util";
import type {
  Kb,
  Removal,
  SystemStatus,
  UpdateStatus,
} from "../../shared/hamm";
import { APPROVED_KBS } from "../../shared/hamm";
import type { WindowsUpdates } from "./update-controller";
import inventory from "./windows/inventory.ps1?raw";
import servicing from "./windows/servicing.ps1?raw";
import elevated from "./windows/elevated.ps1?raw";
import elevation from "./windows/elevation.ps1?raw";
import bootstrap from "./windows/bootstrap.ps1?raw";

const run = promisify(execFile);
const absent = (): UpdateStatus[] =>
  APPROVED_KBS.map((kb) => ({ kb, state: "absent" }));
const unsupported = {
  name: "Windows 10 or 11 required",
  supported: false,
  restartPending: false,
};
const updateStates = [
  "installed",
  "absent",
  "superseded",
  "install-pending",
  "uninstall-pending",
  "unavailable",
];
const removalStates = [
  "removed",
  "pending-restart",
  "skipped",
  "failed",
  "unverified",
];

function encode(script: string): string {
  return Buffer.from(script, "utf16le").toString("base64");
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function readSystem(value: unknown): SystemStatus {
  if (
    record(value) &&
    typeof value.name === "string" &&
    typeof value.supported === "boolean" &&
    typeof value.restartPending === "boolean"
  ) {
    return {
      name: value.name,
      supported: value.supported,
      restartPending: value.restartPending,
    };
  }
  throw new Error("Windows returned an invalid system status.");
}

function readUpdates(
  value: unknown,
  kbs: readonly Kb[],
  states: string[],
  withDetail: true,
): Removal[];
function readUpdates(
  value: unknown,
  kbs: readonly Kb[],
  states: string[],
  withDetail: false,
): UpdateStatus[];
function readUpdates(
  value: unknown,
  kbs: readonly Kb[],
  states: string[],
  withDetail: boolean,
) {
  if (!Array.isArray(value) || value.length !== kbs.length) {
    throw new Error(
      "Windows did not return a result for each requested update.",
    );
  }
  return kbs.map((kb) => {
    const items = value.filter((item) => record(item) && item.kb === kb);
    const item: unknown = items[0];
    if (
      items.length !== 1 ||
      !record(item) ||
      typeof item.state !== "string" ||
      !states.includes(item.state) ||
      (withDetail && typeof item.detail !== "string")
    ) {
      throw new Error("Windows returned an invalid update result.");
    }
    return {
      kb,
      state: item.state,
      ...(withDetail ? { detail: item.detail } : {}),
    };
  });
}

import { createInterface } from "node:readline";

export function createWindowsUpdates(reportStage: (stage: number) => void): WindowsUpdates {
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

  async function invoke(
    script: string,
    readOnly: boolean,
    input?: string,
    trackInventory = false,
  ): Promise<unknown> {
    const args = [
      "-NoLogo",
      "-NoProfile",
      "-NonInteractive",
      "-EncodedCommand",
      encode(script),
    ];
    if (args.join(" ").length + powershell.length > 30_000) {
      throw new Error(
        "The Windows servicing command exceeded the system limit.",
      );
    }

    let stdout: string;
    try {
      const childRun = run(powershell, args, {
        cwd: system32,
        windowsHide: true,
        maxBuffer: 256 * 1024,
        ...(readOnly ? { timeout: 45_000 } : {}),
      });
      if (trackInventory && childRun.child.stderr) {
        const lines = createInterface({ input: childRun.child.stderr });
        lines.on("line", (line) => {
          const match = /^HAMM_STAGE ([1-4])$/.exec(line);
          if (match) reportStage(Number(match[1]));
        });
      }
      childRun.child.stdin?.on("error", () => undefined);
      childRun.child.stdin?.end(input);
      ({ stdout } = await childRun);
    } catch (error) {
      // Child-process errors contain command lines. Keep them out of the renderer.
      if (record(error) && error.killed === true) {
        throw new Error("Windows did not respond in time.");
      }
      throw new Error(
        readOnly
          ? "Windows could not read the update or system status."
          : "Windows did not verify the operation. Check again before retrying.",
      );
    }

    let value: unknown;
    try {
      value = JSON.parse(stdout.trim());
    } catch {
      throw new Error("Windows did not return a readable result.");
    }
    if (record(value) && typeof value.error === "string")
      throw new Error(value.error);
    return value;
  }

  const jsonOutput =
    "[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)\n" +
    "[Console]::WriteLine((ConvertTo-Json -InputObject $result -Depth 4 -Compress))";

  return {
    async system() {
      if (process.platform !== "win32") return unsupported;
      return readSystem(
        await invoke(
          `${inventory}\n$result = Get-HammSystem\n${jsonOutput}`,
          true,
        ),
      );
    },
    async inventory() {
      if (process.platform !== "win32")
        return { system: unsupported, updates: absent() };
      const value = await invoke(
        `${inventory}\n$result = Get-HammInventory\n${jsonOutput}`,
        true, undefined, true,
      );
      if (!record(value))
        throw new Error("Windows returned an invalid update inventory.");
      return {
        system: readSystem(value.system),
        updates: readUpdates(value.updates, APPROVED_KBS, updateStates, false),
      };
    },
    async remove(kbs) {
      if (
        process.platform !== "win32" ||
        !kbs.length ||
        new Set(kbs).size !== kbs.length ||
        !kbs.every((kb) => APPROVED_KBS.includes(kb))
      ) {
        throw new Error("The removal request is invalid.");
      }
      const pipe = `$pipeName = 'Hamm-${randomUUID()}'`;
      const approved = `$approved = @(${kbs.map((kb) => `'${kb}'`).join(",")})`;
      const directCheck = await invoke(
        `[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)\n$p = [Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()\n@{ admin = $p.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator) } | ConvertTo-Json -Compress`,
        true,
      ).catch(() => ({ admin: false }));

      if (record(directCheck) && directCheck.admin === true) {
        const directScript = [
          "$ProgressPreference = 'SilentlyContinue'",
          "$ErrorActionPreference = 'Stop'",
          approved,
          inventory,
          servicing,
          "$systemDir = [Environment]::GetFolderPath([Environment+SpecialFolder]::System)",
          "$dism = Join-Path $systemDir 'WindowsPowerShell\\v1.0\\Modules\\Dism\\Dism.psd1'",
          "if (Test-Path -LiteralPath $dism) { Import-Module $dism -ErrorAction SilentlyContinue }",
          "$result = @{ updates = @(Invoke-HammRemoval $approved) }",
          jsonOutput,
        ].join("\n");
        const value = await invoke(directScript, false);
        if (!record(value))
          throw new Error("Windows returned an invalid removal report.");
        return readUpdates(value.updates, kbs, removalStates, true);
      }

      const worker = encode(
        [approved, inventory, servicing, elevated].join("\n"),
      );
      // RunAs uses ShellExecute. Pass a short bootstrap with the digest of the
      // exact bundled worker, then send the worker itself over the local pipe.
      const hash = createHash("sha256")
        .update(worker, "ascii")
        .digest("base64");
      const bootstrapCode = encode(
        `${pipe}\n$expected = '${hash}'\n${bootstrap.trim()}`,
      );
      if (bootstrapCode.length > 1900) {
        throw new Error(
          "The administrator servicing command exceeded the system limit.",
        );
      }
      const value = await invoke(
        `${pipe}\n$bootstrapCode = '${bootstrapCode}'\n${elevation}`,
        false,
        worker + "\n",
      );
      if (!record(value))
        throw new Error("Windows returned an invalid removal report.");
      return readUpdates(value.updates, kbs, removalStates, true);
    },
    async restart() {
      if (process.platform !== "win32")
        throw new Error("Windows is required to restart this PC.");
      try {
        await run(win32.join(system32, "shutdown.exe"), ["/r", "/t", "0"], {
          cwd: system32,
          windowsHide: true,
          timeout: 10_000,
        });
      } catch (error) {
        const code =
          record(error) && typeof error.code === "number"
            ? ` (code ${error.code})`
            : "";
        throw new Error(
          `Windows could not restart the computer${code}. You can restart from the Start menu.`,
        );
      }
    },
  };
}
