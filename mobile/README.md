# Abbasi Driver (mobile app)

The drivers' app for Android and iOS, written with Expo (React Native). It uses the Laravel API in this
project (`/api/v1`, see [docs/API.md](../docs/API.md)), so it shares the web app's database and rules.

## Run it locally

1. Start the API so phones on your Wi-Fi can reach it (from the project root):

    ```bash
    php artisan serve --host=0.0.0.0 --port=8001
    ```

2. Start the app:

    ```bash
    cd mobile
    npm install      # first time only
    npm start
    ```

3. Open it:
    - **Phone:** install Expo Go, join the same Wi-Fi, scan the QR code (Android: in Expo Go; iPhone: with the Camera).
    - **Browser:** press `w`.

Log in with a driver's login (create one on the web app's **Drivers & vehicles** page). The driver sees work
only after the office has given it to them and pressed **Send**.

The app looks for the API on port 8001 of the computer running `npm start`. To use another server:

```bash
EXPO_PUBLIC_API_URL=https://your-domain npm start
```

## Build the Android APK (live server)

A release build talks to the live server, `https://app.abbasipoultryservices.com` (see `LIVE_SERVER_URL` in
`src/api.ts`). It needs JDK 17 and the Android SDK (platform 37, build-tools 37.0.0, NDK 27.1.12297006).

```bash
cd mobile
npx expo prebuild --platform android --no-install   # makes ./android (not committed)
cd android
JAVA_HOME=~/.local/jdk ANDROID_HOME=~/Android/Sdk NODE_ENV=production \
  ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a,armeabi-v7a
```

The APK is `android/app/build/outputs/apk/release/app-release.apk`. It is signed with the debug key, which is
fine for installing on your own phones; the Play Store needs a proper release key.

## Where things are

| File | What |
| --- | --- |
| `App.tsx` | Chooses the login or Today screen; remembers the login |
| `src/api.ts` | Every call to the server |
| `src/screens/` | Login, Today |
| `src/forms/` | Collected, Delivered, Not delivered, Bring back stock |
| `src/ui.tsx` | Buttons, inputs, pop-up forms |

Check the code with `npm run types:check`.
