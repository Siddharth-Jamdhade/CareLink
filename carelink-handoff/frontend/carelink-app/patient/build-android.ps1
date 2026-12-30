$ErrorActionPreference="Stop"
$PSNativeCommandUseErrorActionPreference=$true
Push-Location (Split-Path $PSScriptRoot -Parent)
try {
New-Item -ItemType Directory -Force build/patient-sdk/dex,build/patient-sdk/classes | Out-Null
node patient/build.cjs
$jdk="$env:JAVA_HOME\bin"
$sdk="$env:ANDROID_HOME"
$bt="$sdk\build-tools\36.0.0"
$api="$sdk\platforms\android-36\android.jar"
$src=(Resolve-Path android/app/src/main).Path
Set-Location build/patient-sdk
# The standalone SDK build uses platform themes and only the patient resources.
New-Item -ItemType Directory -Force res/drawable,res/values,assets/carelink | Out-Null
Copy-Item "$src\res\drawable\carelink_mark.xml" res/drawable/
Copy-Item "$src\res\values\strings.xml" res/values/
foreach ($file in "origin.txt","patient.js","patient.css","index.html","care-mother.webp","growth-v2.bin","growth-v2.webp") {
    Copy-Item "$src\assets\carelink\$file" assets/carelink/
}
(Get-Content "$src\AndroidManifest.xml" -Raw).Replace('<manifest xmlns:android=', '<manifest package="in.carelink.mobile" xmlns:android=') | Set-Content AndroidManifest.xml -Encoding utf8
& "$bt\aapt2.exe" compile --dir res -o resources.zip
& "$bt\aapt2.exe" link -o base.apk -I $api --manifest AndroidManifest.xml -A assets --min-sdk-version 24 --target-sdk-version 36 --version-code 3 --version-name 1.2 resources.zip
& "$jdk\javac.exe" -encoding UTF-8 --release 11 -cp $api -d classes "$src\java\in\carelink\mobile\MainActivity.java"
& "$jdk\jar.exe" cf classes.jar -C classes .
& "$jdk\java.exe" -cp "$bt\lib\d8.jar" com.android.tools.r8.D8 --min-api 24 --lib $api --output dex classes.jar
& "$jdk\jar.exe" uf base.apk -C dex classes.dex
& "$bt\zipalign.exe" -p -f 4 base.apk aligned.apk
$out="CareLink-Patient-1.2.apk"
& "$jdk\java.exe" -jar "$bt\lib\apksigner.jar" sign --ks "$env:USERPROFILE\.android\debug.keystore" --ks-key-alias androiddebugkey --ks-pass pass:android --key-pass pass:android --out $out aligned.apk
& "$jdk\java.exe" -jar "$bt\lib\apksigner.jar" verify --print-certs $out
& "$bt\aapt2.exe" dump badging $out | Select-String "package:|sdkVersion|application-label:|uses-permission"
} finally { Pop-Location }
