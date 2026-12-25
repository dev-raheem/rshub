# RSHUB Shopping — Android & iOS app

Customer app for the RSHUB marketplace ("Har Zaroorat, Ek Hi Hub!"), built with **Expo SDK 58**, React Native 0.88,
Expo Router, TanStack Query and the shared contract in `@rshub/shared` (types, zod schemas, brand tokens, order state
machine). Every screen talks to the real NestJS API (`/api/v1`); there is no mock data.

## What's inside

| Area | Screens / features |
| --- | --- |
| Launch | Brand splash (navy `#0A1633` + RSHUB mark) held until fonts and the stored session are ready; 3-slide onboarding shown once |
| Auth | Mobile OTP (request / verify, resend countdown, `NAME_REQUIRED` → name step), email or mobile + password, register, forgot password |
| Tabs | Home (`GET /home`: hero carousel, categories, flash sale countdown, product rails, brands, promo strips, recommended, recently viewed), Categories (tree), Search (autocomplete, sort & filter sheets, infinite scroll), Cart (guest or account, quantity, coupons), Account |
| Shopping | Product detail (gallery with full-screen pinch / double-tap zoom, variants, stock, pincode delivery check, highlights, specs, reviews, related), category listing, wishlist |
| Checkout | Address select / add (addressSchema + state picker), Razorpay or COD, live quote, `POST /orders` with `Idempotency-Key` + `expectedTotalPaise`, `PRICE_CHANGED` / `OUT_OF_STOCK` / `COD_UNAVAILABLE` / `CART_CHANGED` handling |
| Payment | Razorpay Checkout inside a WebView → `POST /payments/razorpay/verify` (success is shown **only** after the server verifies), retry via `POST /orders/:id/pay`, UPI app intents open outside the WebView |
| After sales | Orders list + detail with tracking timeline, cancel, return request, write review, returns list, addresses CRUD, notifications, support tickets, AI support chat, AI shopping assistant, privacy (personalisation, clear history, export / delete requests), profile & password |
| Platform | Bearer token in the keychain / keystore (`expo-secure-store`), guest cart in AsyncStorage merged at sign-in (`POST /cart/merge`), FCM / APNs push registration, deep links (`rshub://`), haptics, skeletons, pull-to-refresh, offline messaging, Android back handling |

## Project layout

```
src/app/            Expo Router routes (paths mirror the website: /p/:slug, /c/:slug, /search, /account/orders/:id, /support/tickets/:id ...)
src/components/     UI kit (components/ui), product, home, chat, address form, tracking timeline
src/hooks/          cart, wishlist, debounce
src/lib/            api client, config, theme, push, storage, guest cart, deep-link mapping
src/providers/      React Query + auth/session provider
assets/             fonts, generated icons / splash (scripts/generate-assets.mjs)
```

## Run locally

Prerequisites: Node 22+, pnpm, the RSHUB API running on port 4000 (see the repo root README), and an Android
emulator, iOS simulator or a phone.

```bash
pnpm install                      # from the repo root
pnpm --filter @rshub/shared build # the app imports the compiled shared package
cd apps/mobile
npx expo start                    # press a (Android) / i (iOS), or scan the QR code
```

Expo Go runs everything except remote push on Android (Expo Go has no FCM since SDK 53). Use a development build
for push: `npx expo run:android` / `npx expo run:ios`, or an EAS development build (below).

Demo logins on a seeded local database: customer `demo@rshub.local` / `Demo@12345`.
In development without an SMS provider the API logs OTP codes to its console.

### API URL

The app calls `${EXPO_PUBLIC_API_URL}/api/v1` with `X-Client: mobile` (the API then returns the session token in the
response body) and `Authorization: Bearer <token>`.

| Where the app runs | Value |
| --- | --- |
| Android emulator (default when unset) | `http://10.0.2.2:4000` |
| iOS simulator (default when unset) | `http://localhost:4000` |
| Physical phone on the same Wi-Fi | `http://<your-computer-LAN-IP>:4000` |
| Production | `https://api.rshub.in` |

Copy `.env.example` to `.env.local` and set `EXPO_PUBLIC_API_URL`; restart `expo start` after changing it.
Media URLs that a local API returns as `http://localhost:4000/media/...` are rewritten to the configured origin so
images load on emulators and phones. Release builds must use HTTPS (Android blocks cleartext HTTP in release).

### Checks

```bash
npx @expo/agent-cli typecheck
npx @expo/agent-cli lint
npx expo export --platform android --output-dir /tmp/rshub-android   # proves the bundle builds
npx expo export --platform ios --output-dir /tmp/rshub-ios
```

Brand icons / splash are generated from the RSHUB mark: `pnpm --filter @rshub/mobile generate-assets`.

## Build & release with EAS

App identifiers: Android package and iOS bundle id `in.rshub.shopping`, URL scheme `rshub`.

```bash
npx eas-cli@latest login
npx eas-cli@latest init                       # links the project and writes extra.eas.projectId to app.json
npx eas-cli@latest build:configure            # creates eas.json (development / preview / production profiles)
```

Set the API URL per profile in `eas.json`, for example:

```json
{
  "build": {
    "development": { "developmentClient": true, "distribution": "internal", "env": { "EXPO_PUBLIC_API_URL": "https://staging-api.rshub.in" } },
    "preview": { "distribution": "internal", "env": { "EXPO_PUBLIC_API_URL": "https://staging-api.rshub.in" } },
    "production": { "autoIncrement": true, "env": { "EXPO_PUBLIC_API_URL": "https://api.rshub.in", "EXPO_PUBLIC_WEB_URL": "https://rshub.in" } }
  }
}
```

Development builds need `expo-dev-client` (`npx @expo/agent-cli install expo-dev-client`).

**Android**

```bash
npx eas-cli@latest build --platform android --profile preview      # installable APK for testers
npx eas-cli@latest build --platform android --profile production   # AAB for Google Play
npx eas-cli@latest submit --platform android --latest              # needs a Google Play service-account JSON key
```

**iOS** (Apple Developer account required; EAS manages certificates and provisioning profiles)

```bash
npx eas-cli@latest build --platform ios --profile production
npx eas-cli@latest submit --platform ios --latest                  # uploads to App Store Connect / TestFlight
```

Over-the-air JS updates: `npx eas-cli@latest update --channel production --message "..."` (configure
`runtimeVersion` first).

## Push notifications (FCM / APNs)

The app uses `Notifications.getDevicePushTokenAsync()` — the **native** FCM registration token on Android and the
APNs device token on iOS — because the RSHUB API sends pushes directly through Firebase Cloud Messaging, not through
Expo's push service.

Flow: after sign-in the app explains why notifications help (order updates, payment confirmations, support replies),
asks for permission once, creates the Android `default` channel, gets the device token and registers it with
`POST /notifications/devices { token, platform: 'ANDROID' | 'IOS' }`. On sign-out it calls
`DELETE /notifications/devices { token }` before discarding the session. Tapping a notification opens
`data.url` (a website-style path such as `/account/orders/<id>`, mapped to the same app route) or
`/account/orders/<data.orderId>`; `rshub://account/orders/<id>` links work the same way.

Setup:

1. **Firebase project** → add an Android app with package `in.rshub.shopping`, download `google-services.json`,
   place it in `apps/mobile/` and add `"googleServicesFile": "./google-services.json"` under `expo.android` in
   `app.json` (or upload it as an EAS file secret and reference it from `app.config`).
2. **API side**: create a Firebase service account with the *Firebase Cloud Messaging API* enabled and set the FCM
   credentials in the API environment as `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`
   (`GET /health` then reports `integrations.fcm: true`).
3. **iOS / APNs**: in the Apple Developer portal create an APNs key (`.p8`). EAS adds the Push Notifications
   capability automatically (`expo-notifications` plugin). To deliver iOS pushes through FCM, upload the APNs key in
   Firebase → Project settings → Cloud Messaging → Apple app configuration, add an iOS app with bundle id
   `in.rshub.shopping` and include `GoogleService-Info.plist` via `expo.ios.googleServicesFile`.
   Note: `getDevicePushTokenAsync` returns the raw APNs token on iOS; if the backend sends iOS pushes via FCM it must
   exchange it (or the app must add the Firebase iOS SDK). Sending straight to APNs with the `.p8` key works with the
   raw token as-is.
4. Rebuild the app (push config is native; it is not picked up by Expo Go or OTA updates).

The Android notification icon is `assets/images/notification-icon.png` (white on transparent), tinted royal blue.

## Notes

- Payment success is never assumed from the client: the Razorpay handler result is only forwarded to
  `POST /payments/razorpay/verify`, and the success screen is shown after that call returns `CONFIRMED`. If the app is
  closed mid-payment the API's webhook / expiry job settles the order.
- Every `POST /orders` attempt carries an `Idempotency-Key`. The key is kept when the network drops (retrying can't
  create a second order) and rotated after a definitive server answer.
- The app is light-mode only (`userInterfaceStyle: light`); text follows the OS font-size setting (capped at 1.6x for
  layout safety).
