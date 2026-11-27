$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$WarningPreference = 'SilentlyContinue'
$root = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion'
$cbs = "$root\Component Based Servicing"
$targetKbs = @('KB5132061', 'KB5070311', 'KB5127648')

function Get-HammSystem {
    $version = Get-ItemProperty -LiteralPath 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion'
    $build = [int]$version.CurrentBuild
    $supported = $version.InstallationType -eq 'Client' -and $version.CurrentMajorVersionNumber -eq 10 -and $build -ge 10240
    $name = 'Unsupported Windows version'
    if ($supported) {
        $name = if ($build -ge 22000) { 'Windows 11' } else { 'Windows 10' }
        if ($version.DisplayVersion -match '^\d{2}H[12]$') { $name += " $($version.DisplayVersion)" }
        $name += " (build $build.$($version.UBR))"
    }
    [pscustomobject]@{
        name = $name
        supported = $supported
        restartPending = (Test-Path -LiteralPath "$cbs\RebootPending") -or
            (Test-Path -LiteralPath "$root\WindowsUpdate\Auto Update\RebootRequired")
    }
}

function Get-HammInventory {
    $system = Get-HammSystem
    [Console]::Error.WriteLine('HAMM_STAGE 1')
    $installedIds = @()
    if ($system.supported) {
        [Console]::Error.WriteLine('HAMM_STAGE 2')
        $installedIds = @(
            Get-HotFix -Id $targetKbs -ErrorAction SilentlyContinue |
                ForEach-Object { $_.HotFixID }
        )
    }

    [Console]::Error.WriteLine('HAMM_STAGE 3')
    $updates = foreach ($kb in $targetKbs) {
        $state = if ($system.supported -and ($installedIds -contains $kb)) {
            'installed'
        } else {
            'absent'
        }
        [pscustomobject]@{ kb = $kb; state = $state }
    }
    [Console]::Error.WriteLine('HAMM_STAGE 4')
    [pscustomobject]@{ system = $system; updates = @($updates) }
}
