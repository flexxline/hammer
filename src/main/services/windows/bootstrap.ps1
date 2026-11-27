$ErrorActionPreference = 'Stop'
$pipe = [IO.Pipes.NamedPipeClientStream]::new('.', $pipeName, 'InOut', 'None', 'Identification')
try {
  $pipe.Connect(15000)
  $body = [IO.StreamReader]::new($pipe).ReadLine()
  $hash = [Convert]::ToBase64String([Security.Cryptography.SHA256]::Create().ComputeHash([Text.Encoding]::ASCII.GetBytes($body)))
  if ($hash -cne $expected) { exit 1 }
  & ([ScriptBlock]::Create([Text.Encoding]::Unicode.GetString([Convert]::FromBase64String($body)))) $pipe
} finally {
  $pipe.Dispose()
}
