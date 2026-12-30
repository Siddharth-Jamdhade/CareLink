# CareLink Patient for Android 1.2

[Download the hospital-linked APK](https://github.com/Siddharth-Jamdhade/CareLink/raw/refs/heads/main/CareLink-Patient-1.2.apk) · [Android source patch](CareLink-Android-1.2.patch) · [Patient website](https://carelink-hospital-portal-sj.jamdhadesiddharth69.chatgpt.site/mobile)

Install over the original **CareLink** 1.1 test build. This updates `in.carelink.mobile` to version code 3. CareLink Preview is a different, offline app. The new test build is signed with the same Android debug certificate as the original. Use a fictional hospital-issued test account for validation. Do not distribute this debug build for clinical use.

APK SHA-256: `15d8a87493149fddb76766c612c8e022e4383333eada9d62a41709448723a492`

## Hospital connection

The APK packages the React screens, styles, educational WebGL model, preview image and assets. The app reads the hospital origin from the existing Capacitor configuration at build time. The hospital provides the patient session, appointments, care and diet plans, records and original documents via the existing HTTPS `/api/patient/` routes. Login requires an internet connection. The screen refreshes on return to the app, on manual refresh and once per minute while visible. Acknowledgements and callback requests are submitted to the hospital. The visit checklist is local to the current session.

The patient website and its hosted download are managed separately. This Android release does not change the deployed website, hospital staff sign-in, database schema, or clinical records. The existing hospital access controls still apply. The educational model covers weeks 12–40 and is not a patient scan.

## Build from the source patch

From the repository root, run the following once if the patient directory is absent. The patch contains the source changes and three binary assets. It applies to the Android files at commit `e3565d5`.

```powershell
git apply --check CareLink-Android-1.2.patch
git apply CareLink-Android-1.2.patch
cd carelink-handoff/frontend/carelink-app
npm install --legacy-peer-deps
npm --prefix patient install
cd android
.\gradlew.bat assembleDebug
```

For the same lightweight SDK build used for the uploaded artifact, run `patient/build-android.ps1` from the app folder after installing the patient dependencies. Set JAVA_HOME and ANDROID_HOME, install build-tools 36.0.0 and platform 36, and use an existing Android debug keystore. Never commit a keystore. A different signer cannot update this build in place.

## Verification

The APK manifest and signature were verified. The client ran against the patient route implementation with an in-memory database and two fictional accounts, including sign-in, refresh after an edit, document isolation, callback requests, logout and password changes. The public endpoint required login. Physical Android testing and an authenticated session against the live deployment remain outstanding.
