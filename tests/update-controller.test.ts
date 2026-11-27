import assert from "node:assert/strict";
import { test } from "node:test";
import { APPROVED_KBS } from "../src/shared/hamm.ts";
import type {
  Kb,
  Removal,
  SystemStatus,
  UpdateStatus,
} from "../src/shared/hamm.ts";
import { UpdateController } from "../src/main/services/update-controller.ts";
import type { WindowsUpdates } from "../src/main/services/update-controller.ts";

const system: SystemStatus = {
  name: "Windows 11",
  supported: true,
  restartPending: false,
};
const [newest, preview, older] = APPROVED_KBS;

function simulate(
  options: {
    system?: SystemStatus;
    states?: UpdateStatus["state"][];
    remove?: WindowsUpdates["remove"];
    restart?: WindowsUpdates["restart"];
  } = {},
) {
  const fixture = options.system ?? system;
  const states = options.states ?? ["installed", "absent", "superseded"];
  const updates = APPROVED_KBS.map((kb, index) => ({
    kb,
    state: states[index],
  }));
  return new UpdateController({
    system: async () => fixture,
    inventory: async () => ({ system: fixture, updates }),
    remove:
      options.remove ??
      (async (kbs) =>
        kbs.map((kb) => ({ kb, state: "removed", detail: "Verified" }))),
    restart: options.restart ?? (async () => undefined),
  });
}

test("only installed updates from the confirmed scan reach servicing", async () => {
  let requested: readonly Kb[] = [];
  const app = simulate({
    remove: async (kbs) => {
      requested = kbs;
      return [
        { kb: newest, state: "removed", detail: "DISM verified removal" },
      ];
    },
  });
  await assert.rejects(app.remove("unapproved"), /Check for updates/);
  const { approval, updates } = await app.check();
  assert.ok(approval);
  assert.deepEqual(updates, [
    { kb: newest, state: "installed" },
    { kb: preview, state: "absent" },
    { kb: older, state: "superseded" },
  ]);
  assert.equal((await app.remove(approval)).complete, true);
  assert.deepEqual(requested, [newest]);
  await assert.rejects(app.remove(approval), /Check for updates/);
  await assert.rejects(app.restart(), /no verified Hamm operation/);
});

test("pending system restart, missing updates, and unsupported systems do not receive approval", async () => {
  for (const app of [
    simulate({ system: { ...system, restartPending: true } }),
    simulate({ system: { ...system, supported: false } }),
    simulate({ states: ["absent", "absent", "superseded"] }),
  ]) {
    assert.equal((await app.check()).approval, null);
  }
});

test("new checks invalidate stale approvals", async () => {
  const app = simulate();
  const original = (await app.check()).approval!;
  const current = (await app.check()).approval!;
  assert.notEqual(current, original);
  await assert.rejects(app.remove(original), /Check for updates/);
  assert.equal((await app.remove(current)).complete, true);
});

test("serializes repeated requests and identifies when the window must stay open", async () => {
  let resolveRemoval!: (value: Removal[]) => void;
  const result = new Promise<Removal[]>((resolve) => {
    resolveRemoval = resolve;
  });
  const app = simulate({ remove: () => result });
  const check = app.check();
  await assert.rejects(app.check(), /already in progress/);
  const { approval } = await check;
  const removing = app.remove(approval!);
  assert.equal(app.isServicing, true);
  await assert.rejects(app.check(), /already in progress/);
  await assert.rejects(app.remove(approval!), /already in progress/);
  await assert.rejects(app.restart(), /already in progress/);
  resolveRemoval([{ kb: newest, state: "removed", detail: "Verified" }]);
  await removing;
  assert.equal(app.isServicing, false);
});

test("partial results remain partial and never trigger an automatic restart", async () => {
  let restartCount = 0;
  const app = simulate({
    states: ["installed", "installed", "superseded"],
    remove: async () => [
      {
        kb: newest,
        state: "pending-restart",
        detail: "DISM confirmed pending removal",
      },
      {
        kb: preview,
        state: "failed",
        detail: "Windows marked this package permanent",
      },
    ],
    restart: async () => {
      restartCount++;
      if (restartCount === 1) throw new Error("Windows denied restart");
    },
  });
  const result = await app.remove((await app.check()).approval!);
  assert.equal(result.complete, false);
  assert.equal(result.restartRequired, true);
  assert.equal(restartCount, 0);
  await assert.rejects(app.restart(), /denied restart/);
  await app.restart();
  assert.equal(restartCount, 2);
  await assert.rejects(app.restart(), /no verified Hamm operation/);
});

test("a fully verified pending removal allows a separate restart request", async () => {
  const app = simulate({
    remove: async () => [
      { kb: newest, state: "pending-restart", detail: "Verified" },
    ],
  });
  const result = await app.remove((await app.check()).approval!);
  assert.equal(result.complete, true);
  assert.equal(result.restartRequired, true);
  await app.restart();
});

test("cancellation and system failure release the lock and consume approval", async () => {
  const app = simulate({
    remove: async () => {
      throw new Error("Administrator approval was cancelled.");
    },
  });
  const { approval } = await app.check();
  await assert.rejects(app.remove(approval!), /approval was cancelled/);
  assert.equal(app.isServicing, false);
  await assert.rejects(app.remove(approval!), /Check for updates/);
  assert.ok((await app.check()).approval);
});

test("an unverified response cannot be reported as a successful removal", async () => {
  const app = simulate({
    remove: async () => [
      { kb: newest, state: "unverified", detail: "Package remained installed" },
    ],
  });
  const result = await app.remove((await app.check()).approval!);
  assert.equal(result.complete, false);
  assert.equal(result.restartRequired, false);
  await assert.rejects(app.restart(), /no verified Hamm operation/);
});
