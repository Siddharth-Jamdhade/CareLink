# CareLink Patient 1.2.6 for Android

[Download the signed test APK](https://github.com/Siddharth-Jamdhade/CareLink/raw/refs/heads/main/CareLink-Patient-1.2.6.apk) · [Android source](carelink-handoff/frontend/carelink-app/android/app/src/main) · [Patient screens](carelink-handoff/frontend/carelink-app/patient) · [Patient website](https://carelink-hospital-portal-sj.jamdhadesiddharth69.chatgpt.site/mobile)

Use fictional hospital-issued accounts on a dedicated test phone. Version 1.2.6 uses package `in.carelink.mobile`, version code 9 and the existing Android debug signer. Install as an update over the matching earlier test build. This prototype is unsuitable for clinical distribution.

APK SHA-256 `bf7f8706cd92787a5e23579a0d4178ca1c2117a9e94fcf44c22e95f2aeda5d9f`

## What changed

- Sign in once. The app stores the login locally using AES-GCM with a key held by Android Keystore. It checks the hospital session before displaying records and can renew an expired session. Reopening requires connectivity.
- Choose **Profile → Sign out of this account** before handing the phone to another person. This clears the saved login and cookie locally. Server revocation is attempted in the background and requires a connection. An offline server session can remain valid until it expires.
- The app checks that a restored record belongs to the remembered patient. A password change or invalidated login can require signing in again.
- The redesigned patient screens, growth model, visits, care plans, original documents, review acknowledgements and callback requests are included. Back closes the viewer without showing the former CL-0 error.
- The hospital address comes from the HTTPS server URL in the Capacitor configuration. Website deployments are separate from GitHub uploads.

## Standalone SDK build

Use PowerShell 7.3+, Node.js 24, a JDK with JAVA_HOME set, Android SDK platform 36 and build-tools 36.0.0 with ANDROID_HOME set. Use your own existing Android debug keystore. Never commit signing keys. A different signer cannot update this APK in place.

```powershell
Set-Location carelink-handoff/frontend/carelink-app
npm --prefix patient install
.\patient\build-android.ps1
```

The build writes `build/patient-sdk/CareLink-Patient-1.2.6.apk`. The old 1.2 patch at repository root is historical and should not be applied to current main.

## Testing

From the repository root, install the staff frontend and hospital portal dependencies as well. The integration test uses Node.js 24, jsdom and esbuild. It loads the built patient screens against an in-memory database and a simulated Android bridge.

```powershell
npm --prefix carelink-handoff/frontend/carelink-app ci
npm --prefix carelink-hospital-portal ci
$env:NODE_PATH = (Resolve-Path 'carelink-handoff/frontend/carelink-app/node_modules').Path + ';' + (Resolve-Path 'carelink-handoff/frontend/carelink-app/patient/node_modules').Path + ';' + (Resolve-Path 'carelink-hospital-portal/node_modules').Path
node carelink-handoff/frontend/carelink-app/patient/session.test.cjs
```

Verify saved sign-in, account switching, expiry and logout on a physical test device before relying on those flows. The automated checks do not exercise a real device's Keystore or the live hospital service.
