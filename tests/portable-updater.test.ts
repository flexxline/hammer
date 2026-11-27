import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  PortableUpdater,
  buildPortableCleanupScript,
  buildPortableSwapScript,
  isAllowedDownloadUrl,
  isNewerVersion,
  validateManifest,
} from "../src/main/services/portable-updater.ts";

test("semver comparison detects newer versions accurately", () => {
  assert.equal(isNewerVersion("1.5.1", "1.5.0"), true);
  assert.equal(isNewerVersion("v2.0.0", "1.9.9"), true);
  assert.equal(isNewerVersion("1.5.0", "1.5.0"), false);
  assert.equal(isNewerVersion("1.4.9", "1.5.0"), false);
});

test("download URL validator restricts updates to flexxline/hammer GitHub releases", () => {
  assert.equal(
    isAllowedDownloadUrl(
      "https://github.com/flexxline/hammer/releases/download/v1.5.1/Hamm-1.5.1-x64-portable.exe",
    ),
    true,
  );
  assert.equal(
    isAllowedDownloadUrl(
      "https://objects.githubusercontent.com/github-production-release-asset/12345",
    ),
    true,
  );
  assert.equal(
    isAllowedDownloadUrl(
      "https://github.com/otheruser/hammer/releases/download/v1.5.1/Hamm.exe",
    ),
    false,
  );
  assert.equal(
    isAllowedDownloadUrl("http://github.com/flexxline/hammer/releases/download/v1.5.1/Hamm.exe"),
    false,
  );
  assert.equal(
    isAllowedDownloadUrl("https://evil.example.com/Hamm.exe"),
    false,
  );
});

test("manifest validation requires valid version, HTTPS release URL, and 64-char sha256", () => {
  const valid = validateManifest({
    version: "1.5.1",
    url: "https://github.com/flexxline/hammer/releases/download/v1.5.1/Hamm-1.5.1-x64-portable.exe",
    sha256: "a".repeat(64),
  });
  assert.deepEqual(valid, {
    version: "1.5.1",
    url: "https://github.com/flexxline/hammer/releases/download/v1.5.1/Hamm-1.5.1-x64-portable.exe",
    sha256: "a".repeat(64),
  });
  assert.equal(
    validateManifest({
      version: "1.5.1",
      url: "https://github.com/flexxline/hammer/releases/download/v1.5.1/Hamm.exe",
      sha256: "short",
    }),
    null,
  );
});

test("buildPortableSwapScript includes retry loop, cleanup, and target relaunch", () => {
  const script = buildPortableSwapScript(4242, "C:\\Temp\\Hamm-update.exe", "C:\\Apps\\Hamm.exe");
  assert.match(script, /Wait-Process -Id 4242 -Timeout 15/);
  assert.match(script, /for \(\$i = 0; \$i -lt 30; \$i\+\+\)/);
  assert.match(script, /Copy-Item -LiteralPath \$src -Destination \$dst -Force/);
  assert.match(script, /Remove-Item -LiteralPath \$src -Force/);
  assert.match(script, /Start-Process -FilePath \$dst/);
});

test(
  "PortableUpdater.install releases isUpdating before calling onQuit",
  { skip: process.platform !== "win32" },
  async () => {
    const payload = Buffer.from("hamm-portable-binary-test");
    const sha256 = createHash("sha256").update(payload).digest("hex");
    let wasUpdatingInsideQuit: boolean | null = null;
    let spawnedScript = "";

    const updater = new PortableUpdater({
      currentVersion: "1.5.2",
      portableExe: join(tmpdir(), "Hamm-target-test.exe"),
      isPackaged: true,
      onProgress: () => undefined,
      onQuit: () => {
        wasUpdatingInsideQuit = updater.isUpdating;
      },
      launchSwapper: (script) => {
        spawnedScript = script;
      },
      fetchImpl: async (input) => {
        const url = String(input);
        if (url.endsWith("latest-portable.json")) {
          return new Response(
            JSON.stringify({
              version: "1.5.3",
              url: "https://github.com/flexxline/hammer/releases/download/v1.5.3/Hamm-1.5.3-x64-portable.exe",
              sha256,
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response(payload, {
          status: 200,
          headers: { "content-length": String(payload.byteLength) },
        });
      },
    });

    const check = await updater.check();
    assert.deepEqual(check, { available: true, version: "1.5.3" });
    await updater.install();

    assert.equal(wasUpdatingInsideQuit, false);
    assert.equal(updater.isUpdating, false);
    assert.match(spawnedScript, /Hamm-update-1\.5\.3-/);

    const stagedMatch = /\$src = '([^']+)'/.exec(spawnedScript);
    if (stagedMatch?.[1]) {
      await unlink(stagedMatch[1]).catch(() => undefined);
    }
  },
);

test(
  "PortableUpdater.install uses seamless launchHandoff when available and skips fallback swapper",
  { skip: process.platform !== "win32" },
  async () => {
    const payload = Buffer.from("hamm-handoff-binary");
    const sha256 = createHash("sha256").update(payload).digest("hex");
    let swapperCalled = false;
    let fusedVersion = "";
    let quitFused: boolean | null = null;
    let receivedTarget = "";
    let stagedPath = "";

    const updater = new PortableUpdater({
      currentVersion: "1.5.4",
      portableExe: "C:\\Games\\Hamm.exe",
      isPackaged: true,
      onProgress: () => undefined,
      onBeginFusing: (next) => {
        fusedVersion = next;
      },
      launchHandoff: async ({ stagingPath, targetExe }) => {
        stagedPath = stagingPath;
        receivedTarget = targetExe;
        return true;
      },
      launchSwapper: () => {
        swapperCalled = true;
      },
      onQuit: (fused) => {
        quitFused = fused;
      },
      fetchImpl: async (input) => {
        const url = String(input);
        if (url.endsWith("latest-portable.json")) {
          return new Response(
            JSON.stringify({
              version: "1.5.5",
              url: "https://github.com/flexxline/hammer/releases/download/v1.5.5/Hamm-1.5.5-x64-portable.exe",
              sha256,
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response(payload, {
          status: 200,
          headers: { "content-length": String(payload.byteLength) },
        });
      },
    });

    await updater.check();
    await updater.install();

    assert.equal(fusedVersion, "1.5.5");
    assert.equal(receivedTarget, "C:\\Games\\Hamm.exe");
    assert.equal(swapperCalled, false);
    assert.equal(quitFused, true);
    assert.equal(updater.isUpdating, false);
    assert.match(buildPortableCleanupScript(123, [stagedPath]), /Remove-Item/);

    if (stagedPath) {
      await unlink(stagedPath).catch(() => undefined);
    }
  },
);
