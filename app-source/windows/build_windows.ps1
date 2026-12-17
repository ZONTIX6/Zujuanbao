param(
    [string]$OutZip = ""
)

$ErrorActionPreference = "Stop"

# 工程位置：app-source/windows/build_windows.ps1
$WinDir = $PSScriptRoot
$AppSource = Split-Path -Parent $WinDir
$Root = Split-Path -Parent $AppSource
$WwwDir = Join-Path $AppSource "www"
$BuildRoot = Join-Path $WinDir "build"
$AppDirName = "组卷宝-Windows-v2.5.0"
$StageDir = Join-Path $BuildRoot $AppDirName
$AppDir = Join-Path $StageDir "resources\app"

if (-not $OutZip) { $OutZip = Join-Path $Root "组卷宝-Windows-v2.5.0.zip" }
if (-not [System.IO.Path]::IsPathRooted($OutZip)) { $OutZip = Join-Path $Root $OutZip }

# 查找 Electron 离线包：优先使用 electron 缓存中的 win32-x64 压缩包
$ElectronZip = $null
$CacheRoot = Join-Path $env:LOCALAPPDATA "electron\Cache"
if (Test-Path $CacheRoot) {
    $ElectronZip = Get-ChildItem -Path $CacheRoot -Recurse -Filter "electron-v*-win32-x64.zip" -ErrorAction SilentlyContinue |
        Sort-Object LastWriteTime -Descending | Select-Object -First 1 -ExpandProperty FullName
}
if (-not $ElectronZip) {
    throw "未找到 Electron 离线包（electron-v*-win32-x64.zip）。请先执行：npm install --save-dev electron@45.7.0，或把 Electron win32-x64 压缩包放到 $CacheRoot 下。"
}
Write-Output "==> Electron 离线包：$ElectronZip"

if (Test-Path $BuildRoot) { Remove-Item -Recurse -Force $BuildRoot }
New-Item -ItemType Directory -Path $BuildRoot -Force | Out-Null

Write-Output "==> [1/4] 解压 Electron 运行时"
Expand-Archive -LiteralPath $ElectronZip -DestinationPath $StageDir -Force

$DefaultAsar = Join-Path $StageDir "resources\default_app.asar"
if (Test-Path $DefaultAsar) { Remove-Item -Force $DefaultAsar }

Write-Output "==> [2/4] 写入组卷宝应用文件"
New-Item -ItemType Directory -Path $AppDir -Force | Out-Null
Copy-Item -LiteralPath (Join-Path $WinDir "package.json") -Destination $AppDir -Force
Copy-Item -LiteralPath (Join-Path $WinDir "main.js") -Destination $AppDir -Force
Copy-Item -LiteralPath (Join-Path $WinDir "preload.js") -Destination $AppDir -Force
Copy-Item -LiteralPath (Join-Path $WinDir "assets") -Destination $AppDir -Recurse -Force
New-Item -ItemType Directory -Path (Join-Path $AppDir "www") -Force | Out-Null
Copy-Item -Path (Join-Path $WwwDir "*") -Destination (Join-Path $AppDir "www") -Recurse -Force

# 附带一份使用说明，方便解压后直接查看
$Guide = Join-Path $Root "使用说明.md"
if (Test-Path $Guide) {
    Copy-Item -LiteralPath $Guide -Destination (Join-Path $StageDir "使用说明.md") -Force
}

$OldExe = Join-Path $StageDir "electron.exe"
$NewExe = Join-Path $StageDir "组卷宝.exe"
if (Test-Path $OldExe) {
    Move-Item -LiteralPath $OldExe -Destination $NewExe -Force
} else {
    throw "解压后未找到 electron.exe：$OldExe"
}

Write-Output "==> [3/4] 压缩便携版"
if (Test-Path $OutZip) { Remove-Item -Force $OutZip }
$outDir = Split-Path -Parent $OutZip
if ($outDir -and -not (Test-Path $outDir)) { New-Item -ItemType Directory -Path $outDir -Force | Out-Null }
Compress-Archive -Path $StageDir -DestinationPath $OutZip -CompressionLevel Optimal

Write-Output "==> [4/4] 校验"
$zipItem = Get-Item -LiteralPath $OutZip
Write-Output ("输出：" + $zipItem.FullName)
Write-Output ("大小：" + [Math]::Round($zipItem.Length / 1MB, 2) + " MB")
Write-Output ("主程序：" + $NewExe)