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

## Where things are

| File | What |
| --- | --- |
| `App.tsx` | Chooses the login or Today screen; remembers the login |
| `src/api.ts` | Every call to the server |
| `src/screens/` | Login, Today |
| `src/forms/` | Collected, Delivered, Not delivered, Bring back stock |
| `src/ui.tsx` | Buttons, inputs, pop-up forms |

Check the code with `npm run types:check`.
