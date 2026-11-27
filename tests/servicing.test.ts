import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { win32 } from "node:path";
import { test } from "node:test";

const readScript = (name: string) =>
  readFileSync(
    new URL(`../src/main/services/windows/${name}.ps1`, import.meta.url),
    "utf8",
  );
const powershell = win32.join(
  process.env.SystemRoot || "C:\\Windows",
  "System32",
  "WindowsPowerShell",
  "v1.0",
  "powershell.exe",
);

function run(script: string, input?: string) {
  const result = spawnSync(
    powershell,
    [
      "-NoLogo",
      "-NoProfile",
      "-NonInteractive",
      "-EncodedCommand",
      Buffer.from(script, "utf16le").toString("base64"),
    ],
    { encoding: "utf8", windowsHide: true, timeout: 25_000, input },
  );
  assert.equal(result.status, 0, result.stderr || result.error?.message);
  return JSON.parse(result.stdout.trim());
}

test(
  "the Windows servicing script removes RollupFix via DISM and falls back to wusa.exe for standalone KBs",
  { skip: process.platform !== "win32" },
  () => {
    const mock = String.raw`
    $name = 'Package_for_RollupFix~31bf3856ad364e35~amd64~~26100.9974.1.23'
    $script:dismRemoved = 0
    $script:wusaCalls = @()
    $script:hotfixes = @{
      KB5132061 = $true
      KB5070311 = $true
      KB5127648 = $false
    }

    function Get-HammSystem { @{ supported = $true; restartPending = $false } }

    function Get-WindowsPackage([switch]$Online, $PackageName) {
      if ($PackageName) {
        return [pscustomobject]@{ PackageName = $name; PackageState = 'Installed'; Description = 'Fix for KB5132061'; SupportInformation = '' }
      }
      if ($script:dismRemoved -eq 0) {
        return [pscustomobject]@{ PackageName = $name; PackageState = 'Installed' }
      }
      return [pscustomobject]@{ PackageName = $name; PackageState = 'UninstallPending' }
    }

    function Remove-WindowsPackage([switch]$Online, $PackageName, [switch]$NoRestart) {
      if (-not $Online -or -not $NoRestart -or $PackageName -ne $name) { throw 'Unexpected DISM call' }
      $script:dismRemoved++
      [pscustomobject]@{ RestartNeeded = $true }
    }

    function Get-HotFix {
      param($Id, $ErrorAction)
      foreach ($entry in @($Id)) {
        if ($script:hotfixes[$entry]) { [pscustomobject]@{ HotFixID = $entry } }
      }
    }

    function Start-Process {
      param($FilePath, $ArgumentList, [switch]$Wait, $WindowStyle, [switch]$PassThru)
      $script:wusaCalls += $ArgumentList
      if ($ArgumentList -match '/quiet') { return [pscustomobject]@{ ExitCode = 87 } }
      $script:hotfixes['KB5070311'] = $false
      [pscustomobject]@{ ExitCode = 0 }
    }

    $r1 = @(Invoke-HammRemoval @('KB5132061'))
    $r2 = @(Invoke-HammRemoval @('KB5070311', 'KB5127648'))

    try { Invoke-HammRemoval @('KB0000001'); throw 'Expected rejection' }
    catch { if ($_.Exception.Message -notlike '*unsupported update*') { throw } }

    [Console]::WriteLine((ConvertTo-Json -InputObject @{
      dismRemoved = $script:dismRemoved
      wusaCalls = $script:wusaCalls
      r1 = $r1
      r2 = $r2
    } -Depth 5 -Compress))
  `;

    const result = run(
      [readScript("inventory"), readScript("servicing"), mock].join("\n"),
    );

    assert.equal(result.dismRemoved, 1);
    assert.equal(result.r1[0].state, "pending-restart");
    assert.deepEqual(
      result.r2.map((item: { kb: string; state: string }) => [item.kb, item.state]),
      [
        ["KB5070311", "removed"],
        ["KB5127648", "skipped"],
      ],
    );
    assert.deepEqual(result.wusaCalls, [
      "/uninstall /kb:5070311 /quiet /norestart",
      "/uninstall /kb:5070311 /norestart",
    ]);
  },
);

test(
  "the named-pipe bridge returns a worker report and rejects a changed worker",
  { skip: process.platform !== "win32" },
  () => {
    const harmlessWorker = String.raw`
      $writer = [IO.StreamWriter]::new($args[0])
      $writer.WriteLine('{"test":"connected"}')
      $writer.Dispose()
    `;
    const stub = String.raw`
      function Start-Process($FilePath, $WorkingDirectory, $Verb, $WindowStyle, [switch]$PassThru, $ArgumentList) {
        if ($Verb -ne 'RunAs' -or -not $PassThru) { throw 'Unexpected elevated process options' }
        Microsoft.PowerShell.Management\Start-Process -FilePath $FilePath -WorkingDirectory $WorkingDirectory -WindowStyle Hidden -PassThru -ArgumentList $ArgumentList
      }
    `;
    const worker = Buffer.from(harmlessWorker, "utf16le").toString("base64");
    const hash = createHash("sha256").update(worker, "ascii").digest("base64");

    function invoke(input: string) {
      const pipe = `$pipeName = 'Hamm-${crypto.randomUUID()}'`;
      const code = Buffer.from(
        `${pipe}\n$expected = '${hash}'\n${readScript("bootstrap").trim()}`,
        "utf16le",
      ).toString("base64");
      assert.ok(code.length <= 1900, "Expected a short RunAs command");
      return run(
        [
          pipe,
          `$bootstrapCode = '${code}'`,
          stub,
          readScript("elevation"),
        ].join("\n"),
        input + "\n",
      );
    }

    assert.deepEqual(invoke(worker), { test: "connected" });
    const changed = Buffer.from(
      harmlessWorker.replace("connected", "changed"),
      "utf16le",
    ).toString("base64");
    assert.match(invoke(changed).error, /did not verify/);
  },
);

test(
  "inventory checks target KBs via Get-HotFix and reports installed vs absent",
  { skip: process.platform !== "win32" },
  () => {
    const fixture = String.raw`
      function Get-ItemProperty($LiteralPath) {
        [pscustomobject]@{
          CurrentBuild = '19045'; UBR = 5900; DisplayVersion = '22H2';
          InstallationType = 'Client'; CurrentMajorVersionNumber = 10
        }
      }
      function Test-Path($LiteralPath) { return $false }
      function Get-HotFix {
        param($Id, $ErrorAction)
        [pscustomobject]@{ HotFixID = 'KB5070311' }
      }
      [Console]::WriteLine((ConvertTo-Json -InputObject (Get-HammInventory) -Depth 4 -Compress))
    `;
    const result = run([readScript("inventory"), fixture].join("\n"));
    assert.deepEqual(result.system, {
      name: "Windows 10 22H2 (build 19045.5900)",
      supported: true,
      restartPending: false,
    });
    assert.deepEqual(result.updates, [
      { kb: "KB5132061", state: "absent" },
      { kb: "KB5070311", state: "installed" },
      { kb: "KB5127648", state: "absent" },
    ]);
  },
);
