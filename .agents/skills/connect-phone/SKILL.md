---
name: connect-phone
description: >-
  On-demand Android dev-device connection runbook (USB or Wireless ADB + scrcpy
  + Expo dev-client Metro). Activate ONLY when the user asks to connect the
  phone, reopen scrcpy, mirror the device, or test live on Android (codeword:
  "connect phone" / "reopen scrcpy"). Never run proactively on pure code turns.
---

# Connect Android Phone (USB / Wireless + scrcpy + Metro)

Use this skill only on demand when the user asks to connect/mirror their phone or verify UI live on Android.

## 1. Check Device & Forward Port 8081

Run the repo helper in check-only mode first (handles stale shell PATH/ANDROID_HOME, pins SDK `adb.exe` so `scrcpy` and Expo never fight over the ADB server, prefers USB over Wi-Fi, and runs `adb reverse tcp:8081 tcp:8081`):

```powershell
powershell -ExecutionPolicy Bypass -File scripts/dev-android.ps1 -CheckOnly
```

- If it exits non-zero, stop and report its 1-line hint (USB cable/File Transfer/Allow USB debugging, or toggle Wireless debugging on).

## 2. Start Managed Daemons (Only What Is Not Already Running)

Because non-daemon commands in the agent shell terminate child processes on exit, start `scrcpy` and Metro as separate `IsDaemon: true` commands (only if not already running):

- **Mirror (`scrcpy`):** check `Get-Process scrcpy -ErrorAction SilentlyContinue`; if absent, run with `IsDaemon: true`:
  ```powershell
  $env:Path = [Environment]::GetEnvironmentVariable("Path","Machine") + ";" + [Environment]::GetEnvironmentVariable("Path","User"); $env:ANDROID_HOME = [Environment]::GetEnvironmentVariable("ANDROID_HOME","User"); $env:ADB = Join-Path $env:ANDROID_HOME "platform-tools\adb.exe"; & $env:ADB start-server; Start-Sleep -Seconds 2; & $env:ADB reverse tcp:8081 tcp:8081; scrcpy --window-title "FinScholar"
  ```
- **Metro (`expo start --dev-client`):** check `Get-NetTCPConnection -LocalPort 8081 -State Listen -ErrorAction SilentlyContinue`; if absent, run with `IsDaemon: true`:
  ```powershell
  $env:Path = [Environment]::GetEnvironmentVariable("Path","Machine") + ";" + [Environment]::GetEnvironmentVariable("Path","User"); $env:ANDROID_HOME = [Environment]::GetEnvironmentVariable("ANDROID_HOME","User"); $env:JAVA_HOME = [Environment]::GetEnvironmentVariable("JAVA_HOME","User"); npx expo start --dev-client
  ```

## 3. Launch Dev Client

Once Metro is listening on `http://localhost:8081`, open FinScholar directly on the device:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/dev-android.ps1 -NoScrcpy -NoMetro
```

*(Humans running directly in Windows Terminal can simply run `npm run dev:phone` to do everything in one command.)*
