import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isTrustedMicrosoftUrl,
  missingRuntimePackages,
} from "../src/main/services/runtimes.ts";
import type { RuntimeCheck } from "../src/shared/hamm.ts";

const allCppInstalled: RuntimeCheck[] = (
  ["2010", "2012", "2013", "v14"] as const
).flatMap((family) =>
  (["x86", "x64"] as const).map((architecture) => ({
    family,
    architecture,
    installed: true,
  })),
);

test("missingRuntimePackages skips installed VC++ and DirectX and selects only missing ones", () => {
  assert.deepEqual(
    missingRuntimePackages({ cpp: allCppInstalled, directx: ["x86", "x64"] }),
    [],
  );

  const partialCpp = allCppInstalled.map((item) => ({
    ...item,
    installed: !(item.family === "2013" && item.architecture === "x86"),
  }));
  const plan = missingRuntimePackages({ cpp: partialCpp, directx: ["x64"] });
  assert.deepEqual(
    plan.map((item) => item.id),
    ["vc-2013-x86", "directx-web"],
  );
});

test("Microsoft installer URL allowlist accepts official Microsoft domains and rejects untrusted hosts", () => {
  assert.equal(isTrustedMicrosoftUrl("https://aka.ms/vs/17/release/vc_redist.x64.exe"), true);
  assert.equal(
    isTrustedMicrosoftUrl("https://download.microsoft.com/download/1/7/1/1718CCC4-6315-4D8E-9543-8E28A4E18C4C/dxwebsetup.exe"),
    true,
  );
  assert.equal(
    isTrustedMicrosoftUrl("https://download.visualstudio.microsoft.com/download/pr/x/vc_redist.exe"),
    true,
  );
  assert.equal(isTrustedMicrosoftUrl("http://aka.ms/vs/17/release/vc_redist.x64.exe"), false);
  assert.equal(isTrustedMicrosoftUrl("https://example.org/evil.exe"), false);
});
