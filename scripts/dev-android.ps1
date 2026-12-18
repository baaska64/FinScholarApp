<#
.SYNOPSIS
  Idempotent Android dev-session helper for FinScholar (USB or Wireless ADB).
  Checks device connection, forwards Metro port 8081, opens scrcpy if not
  already running, starts Expo dev-client if port 8081 is idle, and launches
  com.lalex.finscholar.
#>
param(
    [switch]$NoScrcpy,
    [switch]$NoMetro,
    [switch]$NoLaunch,
    [switch]$CheckOnly
)

$ErrorActionPreference = 'Stop'

# Refresh PATH / ANDROID_HOME / JAVA_HOME from User + Machine registry so stale
# terminals still find adb, scrcpy, and JDK without hardcoding machine paths.
$machinePath = [Environment]::GetEnvironmentVariable('Path', 'Machine')
$userPath    = [Environment]::GetEnvironmentVariable('Path', 'User')
$env:Path    = ($machinePath, $userPath | Where-Object { $_ }) -join ';'

if (-not $env:ANDROID_HOME) {
    $env:ANDROID_HOME = [Environment]::GetEnvironmentVariable('ANDROID_HOME', 'User')
}
if (-not $env:ANDROID_HOME) {
    $env:ANDROID_HOME = [Environment]::GetEnvironmentVariable('ANDROID_HOME', 'Machine')
}
if (-not $env:JAVA_HOME) {
    $env:JAVA_HOME = [Environment]::GetEnvironmentVariable('JAVA_HOME', 'User')
}

# Prefer Android SDK's adb.exe so scrcpy and Expo share one ADB server and never
# kill each other's daemon due to mismatched adb versions.
$sdkAdb = if ($env:ANDROID_HOME) { Join-Path $env:ANDROID_HOME 'platform-tools\adb.exe' } else { $null }
if ($sdkAdb -and (Test-Path $sdkAdb)) {
    $adb = $sdkAdb
} else {
    $adbCmd = Get-Command adb -ErrorAction SilentlyContinue
    if (-not $adbCmd) {
        Write-Error 'adb not found. Set ANDROID_HOME or add Android platform-tools to PATH.'
        exit 1
    }
    $adb = $adbCmd.Source
}
$env:ADB = $adb

& $adb start-server | Out-Null

function Get-AdbDevices {
    $lines = & $adb devices -l 2>$null | Select-Object -Skip 1 | Where-Object { $_.Trim() -ne '' }
    $devices = @()
    foreach ($line in $lines) {
        if ($line -match '^(\S+)\s+(device|unauthorized|offline)(.*)$') {
            $devices += [PSCustomObject]@{
                Serial  = $Matches[1]
                State   = $Matches[2]
                Details = $Matches[3].Trim()
                IsTcp   = ($Matches[1] -match ':|_adb-tls-connect')
            }
        }
    }
    return $devices
}

$devices = Get-AdbDevices
if ($devices.Count -eq 0) {
    # Give wireless mDNS discovery up to 4s after daemon start (exits early once found).
    for ($w = 0; $w -lt 8; $w++) {
        Start-Sleep -Milliseconds 500
        $devices = Get-AdbDevices
        if ($devices.Count -gt 0) { break }
    }
}

if ($devices.Count -eq 0) {
    Write-Host 'No Android device detected.' -ForegroundColor Yellow
    Write-Host '  USB:      Plug in cable -> set mode to File Transfer -> tap Allow USB debugging.'
    Write-Host '  Wireless: Developer options -> Wireless debugging -> toggle ON (same Wi-Fi).'
    exit 1
}

$ready = @($devices | Where-Object { $_.State -eq 'device' })
if ($ready.Count -eq 0) {
    $unauth = @($devices | Where-Object { $_.State -eq 'unauthorized' })
    if ($unauth.Count -gt 0) {
        Write-Host "Device $($unauth[0].Serial) is unauthorized. Unlock your phone and tap 'Allow USB debugging'." -ForegroundColor Yellow
    } else {
        Write-Host "Device $($devices[0].Serial) is offline. Replug USB or toggle Wireless debugging." -ForegroundColor Yellow
    }
    exit 1
}

# Prefer USB over Wi-Fi if both are attached.
$target = ($ready | Sort-Object -Property IsTcp | Select-Object -First 1)
$transport = if ($target.IsTcp) { 'Wi-Fi' } else { 'USB' }
Write-Host "Connected ($transport): $($target.Serial) [$($target.Details)]" -ForegroundColor Green

& $adb -s $target.Serial reverse tcp:8081 tcp:8081 | Out-Null
Write-Host 'Forwarded tcp:8081 -> tcp:8081' -ForegroundColor Cyan

if ($CheckOnly) {
    exit 0
}

# Launch scrcpy only if not already running.
if (-not $NoScrcpy) {
    $existingScrcpy = Get-Process scrcpy -ErrorAction SilentlyContinue
    if ($existingScrcpy) {
        Write-Host "scrcpy is already running (PID $($existingScrcpy[0].Id))." -ForegroundColor DarkGray
    } else {
        $scrcpyCmd = Get-Command scrcpy -ErrorAction SilentlyContinue
        if ($scrcpyCmd) {
            Start-Process -FilePath $scrcpyCmd.Source -ArgumentList @('-s', $target.Serial, '--window-title', "FinScholar - $($target.Serial)") -WindowStyle Normal
            Write-Host 'Launched scrcpy.' -ForegroundColor Green
        } else {
            Write-Host 'scrcpy not found on PATH; skipping screen mirror.' -ForegroundColor Yellow
        }
    }
}

# Check Metro on port 8081.
$metroUp = [bool](Get-NetTCPConnection -LocalPort 8081 -State Listen -ErrorAction SilentlyContinue)
if (-not $NoMetro -and -not $metroUp) {
    Write-Host 'Starting Expo dev-client (Metro) on http://localhost:8081...' -ForegroundColor Cyan
    Start-Process -FilePath 'cmd.exe' -ArgumentList @('/c', 'npx expo start --dev-client') -WorkingDirectory (Resolve-Path "$PSScriptRoot\..")
    for ($i = 0; $i -lt 15; $i++) {
        Start-Sleep -Seconds 1
        if (Get-NetTCPConnection -LocalPort 8081 -State Listen -ErrorAction SilentlyContinue) {
            $metroUp = $true
            break
        }
    }
} elseif ($metroUp) {
    Write-Host 'Metro is already listening on port 8081.' -ForegroundColor DarkGray
}

# Open FinScholar dev client straight to localhost:8081.
if (-not $NoLaunch) {
    $url = 'finscholarapp://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8081'
    & $adb -s $target.Serial shell am start -a android.intent.action.VIEW -d $url com.lalex.finscholar | Out-Null
    Write-Host 'Launched com.lalex.finscholar -> http://localhost:8081' -ForegroundColor Green
}
