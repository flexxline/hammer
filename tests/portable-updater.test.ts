import assert from "node:assert/strict";
import { test } from "node:test";
import {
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
