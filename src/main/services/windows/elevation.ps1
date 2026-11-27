$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)

$workerCode = [Console]::ReadLine()
if ($workerCode -notmatch '^[A-Za-z0-9+/]+={0,2}$' -or $workerCode.Length -gt 30000) {
    throw 'The administrator servicing command is invalid.'
}

$acl = [System.IO.Pipes.PipeSecurity]::new()
$acl.SetAccessRuleProtection($true, $false)
$user = [System.Security.Principal.WindowsIdentity]::GetCurrent().User
$administrators = [System.Security.Principal.SecurityIdentifier]::new('S-1-5-32-544')
$acl.AddAccessRule([System.IO.Pipes.PipeAccessRule]::new($user, 'FullControl', 'Allow'))
$acl.AddAccessRule([System.IO.Pipes.PipeAccessRule]::new($administrators, 'FullControl', 'Allow'))
$server = [System.IO.Pipes.NamedPipeServerStream]::new(
    $pipeName, [System.IO.Pipes.PipeDirection]::InOut, 1,
    [System.IO.Pipes.PipeTransmissionMode]::Byte, [System.IO.Pipes.PipeOptions]::Asynchronous, 0, 0, $acl
)
try {
    $accept = $server.BeginWaitForConnection($null, $null)
    $systemDir = [Environment]::GetFolderPath([Environment+SpecialFolder]::System)
    $exe = Join-Path $systemDir 'WindowsPowerShell\v1.0\powershell.exe'
    try {
        $worker = Start-Process -FilePath $exe -WorkingDirectory $systemDir -Verb RunAs -WindowStyle Hidden -PassThru -ArgumentList @(
            '-NoLogo', '-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', $bootstrapCode
        )
    } catch {
        $exception = $_.Exception
        while ($exception.InnerException) { $exception = $exception.InnerException }
        if ($exception -is [System.ComponentModel.Win32Exception] -and $exception.NativeErrorCode -eq 1223) {
            [Console]::WriteLine('{"error":"Administrator approval was cancelled."}')
        } else {
            [Console]::WriteLine('{"error":"Windows could not start the administrator servicing process."}')
        }
        return
    }
    while (-not $accept.AsyncWaitHandle.WaitOne(250)) {
        if ($worker.HasExited) {
            [Console]::WriteLine('{"error":"The administrator process exited before reporting a result."}')
            return
        }
    }
    $server.EndWaitForConnection($accept)
    $content = [Text.Encoding]::ASCII.GetBytes($workerCode + [char]10)
    $server.Write($content, 0, $content.Length)
    $server.Flush()
    $reader = [System.IO.StreamReader]::new($server, [System.Text.Encoding]::UTF8)
    try {
        $line = $reader.ReadLine()
        $worker.WaitForExit()
        if ($worker.ExitCode -ne 0 -or [string]::IsNullOrWhiteSpace($line)) {
            [Console]::WriteLine('{"error":"Windows did not verify the operation. Check again before retrying."}')
        } else {
            [Console]::WriteLine($line)
        }
    } finally {
        $reader.Dispose()
    }
} finally {
    $server.Dispose()
}
