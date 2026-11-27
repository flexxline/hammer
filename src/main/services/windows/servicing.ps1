$revisionByKb = @{
    KB5132061 = 9974
    KB5070311 = 7309
    KB5127648 = 9711
}

function New-HammResult($Kb, $State, $Detail) {
    [pscustomobject]@{ kb = $Kb; state = $State; detail = $Detail }
}

function Get-HammErrorCode($Failure) {
    $match = [regex]::Match($Failure.FullyQualifiedErrorId, '0x[0-9a-fA-F]{8}')
    if ($match.Success) { return $match.Value }
    return ('0x{0:X8}' -f $Failure.Exception.HResult)
}

function Find-HammPackageName($Kb) {
    $kbNumber = $Kb -replace '^KB', ''
    $revision = $revisionByKb[$Kb]
    $installed = @(Get-WindowsPackage -Online | Where-Object { $_.PackageState -eq 'Installed' })

    foreach ($pkg in $installed) {
        if ($revision -and $pkg.PackageName -match "^Package_for_RollupFix~31bf3856ad364e35~(?:amd64|arm64)~~(?:26100|26200|26300)\.$revision\.\d+\.\d+$") {
            return $pkg.PackageName
        }
        if ($pkg.PackageName -match "\bKB$kbNumber\b") {
            return $pkg.PackageName
        }
    }

    foreach ($pkg in $installed) {
        if ($pkg.PackageName -like 'Package_for_RollupFix~*') {
            $detail = Get-WindowsPackage -Online -PackageName $pkg.PackageName
            if ($detail.Description -match "\b$Kb\b" -or
                $detail.SupportInformation -match "^https://support\.microsoft\.com/(?:[a-z-]+/)?(?:help/|kb/)?$kbNumber/?$") {
                return $pkg.PackageName
            }
        }
    }
    return $null
}

function Invoke-HammRemoval($Approved) {
    foreach ($kb in $Approved) {
        if ($kb -cnotin $targetKbs) { throw 'The request contains an unsupported update.' }
    }

    $systemDir = [Environment]::GetFolderPath([Environment+SpecialFolder]::System)
    $wusa = Join-Path $systemDir 'wusa.exe'
    $restartNeeded = $false
    $verificationFailed = $false

    foreach ($kb in $Approved) {
        if ($verificationFailed) {
            New-HammResult $kb 'skipped' 'Windows could not verify the previous result.'
            continue
        }

        $system = Get-HammSystem
        if (-not $system.supported) {
            New-HammResult $kb 'skipped' 'This edition of Windows is unsupported.'
            continue
        }
        if ($restartNeeded -or $system.restartPending) {
            New-HammResult $kb 'skipped' 'Windows requires a restart before this update can be processed.'
            continue
        }

        $packageName = $null
        try {
            $packageName = Find-HammPackageName $kb
        } catch {
            $packageName = $null
        }

        if ($packageName) {
            try {
                $change = Remove-WindowsPackage -Online -PackageName $packageName -NoRestart
            } catch {
                $code = Get-HammErrorCode $_
                $message = if ($code -eq '0x800F0825') { 'Windows marks this package as permanent and refused removal.' }
                    else { "Windows refused or could not complete removal ($code)." }
                New-HammResult $kb 'failed' $message
                continue
            }

            try {
                $remaining = @(Get-WindowsPackage -Online | Where-Object { $_.PackageName -eq $packageName })
                $restartNeeded = [bool]$change.RestartNeeded -or (Get-HammSystem).restartPending -or
                    ($remaining.Count -eq 1 -and $remaining[0].PackageState -eq 'UninstallPending')
                if ($remaining.Count -eq 1 -and $remaining[0].PackageState -eq 'UninstallPending') {
                    New-HammResult $kb 'pending-restart' 'DISM confirmed that removal is pending a restart.'
                } elseif ($remaining.Count -eq 0 -or ($remaining.Count -eq 1 -and
                    $remaining[0].PackageState -in @('NotPresent', 'Staged', 'Removed'))) {
                    if ($restartNeeded) {
                        New-HammResult $kb 'pending-restart' 'DISM confirmed that removal is pending a restart.'
                    } else {
                        New-HammResult $kb 'removed' 'DISM confirmed the package is no longer installed.'
                    }
                } else {
                    $verificationFailed = $true
                    New-HammResult $kb 'unverified' 'Windows could not verify the removal result.'
                }
            } catch {
                $verificationFailed = $true
                New-HammResult $kb 'unverified' "DISM could not verify the result ($(Get-HammErrorCode $_))."
            }
            continue
        }

        $present = Get-HotFix -Id $kb -ErrorAction SilentlyContinue
        if (-not $present) {
            New-HammResult $kb 'skipped' 'Windows no longer reports the update as installed.'
            continue
        }

        $kbNumber = $kb -replace '^KB', ''
        try {
            $process = Start-Process -FilePath $wusa -ArgumentList "/uninstall /kb:$kbNumber /quiet /norestart" -Wait -WindowStyle Hidden -PassThru
            $code = [int]$process.ExitCode
            if ($code -eq 87) {
                $process = Start-Process -FilePath $wusa -ArgumentList "/uninstall /kb:$kbNumber /norestart" -Wait -PassThru
                $code = [int]$process.ExitCode
            }
        } catch {
            New-HammResult $kb 'failed' 'Windows Update Standalone Installer could not start.'
            continue
        }

        $stillPresent = [bool](Get-HotFix -Id $kb -ErrorAction SilentlyContinue)
        if ($code -eq 3010) {
            $restartNeeded = $true
            New-HammResult $kb 'pending-restart' 'wusa.exe finished uninstalling. Restart Windows to complete.'
        } elseif ($code -eq 0 -and -not $stillPresent) {
            New-HammResult $kb 'removed' 'wusa.exe confirmed the update is no longer installed.'
        } elseif ($code -eq 0 -and $stillPresent) {
            $restartNeeded = $true
            New-HammResult $kb 'pending-restart' 'wusa.exe finished uninstalling. Restart Windows to complete.'
        } elseif ($code -eq 2359301) {
            New-HammResult $kb 'skipped' 'Windows no longer reports the update as installed.'
        } elseif ($code -eq 2359302) {
            New-HammResult $kb 'failed' 'Windows reports this update cannot be uninstalled (0x00240006).'
        } elseif ($code -eq 1223 -or $code -eq -2147023673) {
            New-HammResult $kb 'failed' 'Administrator approval or removal was cancelled.'
        } else {
            $hex = '0x{0:X8}' -f ($code -band 0xFFFFFFFF)
            New-HammResult $kb 'failed' "wusa.exe could not complete removal ($hex)."
        }
    }
}
