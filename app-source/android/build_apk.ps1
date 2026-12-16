param(
    [ValidateSet("debug", "release")]
    [string]$Variant = "release",
    [string]$OutFile = ""
)

$ErrorActionPreference = "Stop"

# 工程位置：app-source/android/build_apk.ps1
$AndroidDir = $PSScriptRoot
$AppSource = Split-Path -Parent $AndroidDir
$Root = Split-Path -Parent $AppSource
$WwwDir = Join-Path $AppSource "www"

# 可按本机环境调整以下三个路径（也支持通过环境变量 ANDROID_HOME 覆盖 SDK 路径）
$Sdk = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } elseif ($env:ANDROID_SDK_ROOT) { $env:ANDROID_SDK_ROOT } else { "C:\Users\xuzih\AppData\Local\Android\Sdk" }
$Bt = Join-Path $Sdk "build-tools\35.0.0"
$AndroidJar = Join-Path $Sdk "platforms\android-34\android.jar"
if ($env:JAVA_HOME) {
    $JdkBin = Join-Path $env:JAVA_HOME "bin"
} else {
    $JdkBin = Join-Path "C:\Program Files\Microsoft\jdk-21.0.12.101-hotspot" "bin"
}

$Build = Join-Path $AndroidDir "build\$Variant"
$ResZip = Join-Path $Build "res.zip"
$BaseApk = Join-Path $Build "base.apk"
$UnsignedApk = Join-Path $Build "unsigned.apk"
$AlignedApk = Join-Path $Build "aligned.apk"
$KeystoreDir = Join-Path $AndroidDir "keystore"
$Keystore = Join-Path $KeystoreDir "suichoutiku.jks"
$KsAlias = "suichoutiku"
# 签名密码不写入仓库：优先读取环境变量 ZJB_KS_PASS，其次读取本地被忽略的 keystore\ks_pass.txt
$KsPass = $env:ZJB_KS_PASS
$PassFile = Join-Path $KeystoreDir "ks_pass.txt"
if (-not $KsPass -and (Test-Path $PassFile)) { $KsPass = (Get-Content -LiteralPath $PassFile -Raw -Encoding UTF8).Trim() }
if (-not $KsPass) {
    throw "缺少 Android 签名密码：请设置环境变量 ZJB_KS_PASS，或创建本地文件 app-source\android\keystore\ks_pass.txt（keystore 目录已被 .gitignore 忽略，请勿提交到仓库）"
}

if (-not $OutFile) {
    if ($Variant -eq "debug") { $OutFile = Join-Path $Build "suichoutiku-debug.apk" }
    else { $OutFile = Join-Path $Root "组卷宝-v2.4.0.apk" }
}
if (-not [System.IO.Path]::IsPathRooted($OutFile)) { $OutFile = Join-Path $Root $OutFile }

Write-Output "==> Variant: $Variant"
Write-Output "==> OutFile: $OutFile"

foreach ($tool in @(
    (Join-Path $Bt "aapt2.exe"), (Join-Path $Bt "d8.bat"), (Join-Path $Bt "zipalign.exe"), (Join-Path $Bt "apksigner.bat"),
    (Join-Path $JdkBin "javac.exe"), (Join-Path $JdkBin "jar.exe"), $AndroidJar
)) {
    if (-not (Test-Path $tool)) { throw "找不到构建工具：$tool （请检查脚本顶部的 SDK / JDK 路径）" }
}

if (Test-Path $Build) { Remove-Item -Recurse -Force $Build }
New-Item -ItemType Directory -Path $Build | Out-Null
New-Item -ItemType Directory -Path (Join-Path $Build "apk-add\assets\www") -Force | Out-Null
New-Item -ItemType Directory -Path (Join-Path $Build "gen") -Force | Out-Null
New-Item -ItemType Directory -Path (Join-Path $Build "classes") -Force | Out-Null
New-Item -ItemType Directory -Path (Join-Path $Build "dex") -Force | Out-Null

Write-Output "==> [1/7] 复制前端资源到打包暂存目录"
Copy-Item -Path (Join-Path $WwwDir "*") -Destination (Join-Path $Build "apk-add\assets\www") -Recurse -Force

Write-Output "==> [2/7] aapt2 compile"
& (Join-Path $Bt "aapt2.exe") compile --dir (Join-Path $AndroidDir "res") -o $ResZip
if ($LASTEXITCODE -ne 0) { throw "aapt2 compile 失败" }

Write-Output "==> [3/7] aapt2 link"
$linkArgs = @(
    "link", "-o", $BaseApk,
    "-I", $AndroidJar,
    "--manifest", (Join-Path $AndroidDir "AndroidManifest.xml"),
    "--java", (Join-Path $Build "gen"),
    "--min-sdk-version", "24",
    "--target-sdk-version", "34",
    "--version-code", "7",
    "--version-name", "2.4.0",
    "--auto-add-overlay"
)
if ($Variant -eq "debug") { $linkArgs += "--debug-mode" }
$linkArgs += $ResZip
& (Join-Path $Bt "aapt2.exe") @linkArgs
if ($LASTEXITCODE -ne 0) { throw "aapt2 link 失败" }

Write-Output "==> [4/7] javac"
$RJava = Join-Path $Build "gen\com\xuzih\suichoutiku\R.java"
$MainJava = Join-Path $AndroidDir "java\com\xuzih\suichoutiku\MainActivity.java"
& (Join-Path $JdkBin "javac.exe") -encoding UTF-8 -source 8 -target 8 -Xlint:-options -classpath $AndroidJar -d (Join-Path $Build "classes") $RJava $MainJava
if ($LASTEXITCODE -ne 0) { throw "javac 失败" }

Write-Output "==> [5/7] d8 生成 classes.dex"
$ClassesJar = Join-Path $Build "classes.jar"
& (Join-Path $JdkBin "jar.exe") cf $ClassesJar -C (Join-Path $Build "classes") .
if ($LASTEXITCODE -ne 0) { throw "jar 打包 classes 失败" }
& (Join-Path $Bt "d8.bat") --release --min-api 24 --lib $AndroidJar --output (Join-Path $Build "dex") $ClassesJar
if ($LASTEXITCODE -ne 0) { throw "d8 失败" }

Write-Output "==> [6/7] 打包并 zipalign"
Copy-Item $BaseApk $UnsignedApk -Force
# 注意：Windows 下 aapt2 -A 会把资源路径写成反斜杠，导致 WebView 找不到文件；改用 jar 追加 assets（正斜杠路径）
Push-Location $Build
try {
    & (Join-Path $JdkBin "jar.exe") uf $UnsignedApk -C (Join-Path $Build "apk-add") assets -C (Join-Path $Build "dex") classes.dex
    if ($LASTEXITCODE -ne 0) { throw "写入 assets / classes.dex 失败" }
} finally { Pop-Location }
& (Join-Path $Bt "zipalign.exe") -f -p 4 $UnsignedApk $AlignedApk
if ($LASTEXITCODE -ne 0) { throw "zipalign 失败" }

Write-Output "==> [7/7] 签名"
if (-not (Test-Path $Keystore)) {
    New-Item -ItemType Directory -Path $KeystoreDir -Force | Out-Null
    & (Join-Path $JdkBin "keytool.exe") -genkeypair -v -keystore $Keystore -storetype PKCS12 -storepass $KsPass -keypass $KsPass -alias $KsAlias -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Zujuanbao, OU=Personal, O=Personal, L=Nantong, ST=Jiangsu, C=CN"
    if ($LASTEXITCODE -ne 0) { throw "keytool 生成签名失败" }
}
$outDir = Split-Path -Parent $OutFile
if ($outDir -and -not (Test-Path $outDir)) { New-Item -ItemType Directory -Path $outDir -Force | Out-Null }
& (Join-Path $Bt "apksigner.bat") sign --v4-signing-enabled false --ks $Keystore --ks-type PKCS12 --ks-pass "pass:$KsPass" --key-pass "pass:$KsPass" --ks-key-alias $KsAlias --out $OutFile $AlignedApk
if ($LASTEXITCODE -ne 0) { throw "apksigner 签名失败" }

Write-Output "==> 校验"
& (Join-Path $Bt "apksigner.bat") verify --verbose --print-certs $OutFile
if ($LASTEXITCODE -ne 0) { throw "签名校验失败" }
& (Join-Path $Bt "aapt2.exe") dump badging $OutFile | Select-String -Pattern "^package:|^sdkVersion|^targetSdkVersion|^application-label:|^launchable-activity:" | ForEach-Object { $_.Line }
$sizeMb = [math]::Round((Get-Item $OutFile).Length / 1MB, 2)
Write-Output "==> BUILD OK: $OutFile ($sizeMb MB)"
