$ErrorActionPreference = 'Stop'
$pipe = [IO.Pipes.NamedPipeClientStream]::new('.', $pipeName, 'InOut', 'None', 'Identification')
try {
    $pipe.Connect(15000)
    $reader = [IO.StreamReader]::new($pipe)
    $body = $reader.ReadLine()
    $sha = [Security.Cryptography.SHA256]::Create()
    $hash = [Convert]::ToBase64String($sha.ComputeHash([Text.Encoding]::ASCII.GetBytes($body)))
    if ($hash -cne $expected) { exit 1 }
    $script = [Text.Encoding]::Unicode.GetString([Convert]::FromBase64String($body))
    & ([ScriptBlock]::Create($script)) $pipe
} finally {
    $pipe.Dispose()
}
