$connection = $args[0]
$writer = [System.IO.StreamWriter]::new($connection, [System.Text.UTF8Encoding]::new($false))
try {
    $systemDir = [Environment]::GetFolderPath([Environment+SpecialFolder]::System)
    $dism = Join-Path $systemDir 'WindowsPowerShell\v1.0\Modules\Dism\Dism.psd1'
    if (Test-Path -LiteralPath $dism) { Import-Module $dism -ErrorAction SilentlyContinue }
    $response = @{ updates = @(Invoke-HammRemoval $approved) }
    $writer.WriteLine((ConvertTo-Json -InputObject $response -Depth 4 -Compress))
} catch {
    $writer.WriteLine('{"error":"Windows servicing could not complete. Check the system again for pending changes."}')
} finally {
    $writer.Dispose()
}
