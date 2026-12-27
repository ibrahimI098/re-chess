# Publishing Re:Chess — Web, Google Play & Apple App Store

Re:Chess ships one identical Vite production build (`dist/`) across **Web**, **Google Play Store (Android)**, and **Apple App Store (iOS)**, backed by a single shared Firebase project so every player has **one Re:Chess Account** with server-verified entitlements (`<= $4.99` one-time, zero subscriptions, zero ads).

---

## 1. Deploy Shared Firebase Backend (`firestore.rules` + `functions/`)

1. **Create & link your Firebase project**:
   ```bash
   npm install -g firebase-tools
   firebase login
   firebase use --add   # select your shared production project
   ```
2. **Enable Auth & Firestore** in the Firebase Console:
   - Authentication → enable **Email/Password**, **Google**, and **Apple** (required for iOS sign-in).
   - Firestore Database → create in Production mode.
3. **Configure webhook & receipt secrets** for Cloud Functions:
   ```bash
   firebase functions:secrets:set REVENUECAT_WEBHOOK_SECRET
   firebase functions:secrets:set LEMONSQUEEZY_WEBHOOK_SECRET
   firebase functions:secrets:set PADDLE_WEBHOOK_SECRET
   ```
4. **Deploy Security Rules & Anti-Cheat Functions**:
   ```bash
   npm run deploy:rules
   npm --prefix functions install
   npm run deploy:functions
   ```
   Verify `firestore.rules` blocks direct client writes to `users/{uid}.entitlements`, `verifiedPurchases`, `serverWallet`, and `antiCheatFlags`.

---

## 2. Publish the Secured Web App

Set production environment variables in `.env.production` (or your hosting provider's dashboard):

```env
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=...
VITE_FIREBASE_PROJECT_ID=...
VITE_FIREBASE_STORAGE_BUCKET=...
VITE_FIREBASE_MESSAGING_SENDER_ID=...
VITE_FIREBASE_APP_ID=...

# Enforce server-verified unlocks (disables local preview unlocks)
VITE_STRICT_SERVER_ENTITLEMENTS=true

# Optional Web Checkout URLs (RevenueCat Web Billing / Paddle / Lemon Squeezy)
VITE_CHECKOUT_URL_CLUB_PASS=https://...
VITE_CHECKOUT_URL_COSMETICS_VAULT=https://...
VITE_CHECKOUT_URL_PACK_COZY_CABIN=https://...
VITE_CHECKOUT_URL_PACK_TOURNAMENT_PRO=https://...
VITE_CHECKOUT_URL_PACK_ROYAL_MARBLE=https://...
VITE_CHECKOUT_URL_PACK_MIDNIGHT_NEON=https://...
```

### Option A — Firebase Hosting (Recommended)
`firebase.json` already configures `dist/`, SPA rewrites, `.well-known` JSON headers, and strict CSP/HSTS headers:
```bash
npm run build
firebase deploy --only hosting
```

### Option B — Cloudflare Pages / Netlify
Connect the GitHub repository with:
- **Build command**: `npm run build`
- **Publish directory**: `dist`

`public/_headers` is copied automatically to `dist/_headers` and enforces `Content-Security-Policy`, `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Permissions-Policy`.

### Option C — GitHub Pages
Run `npm run build` and publish `dist/` (uses relative `base: './'` in `vite.config.ts`). Note: GitHub Pages does not apply `_headers`; put Cloudflare in front if you need custom HTTP security headers on a custom domain.

---

## 3. Build & Submit Android App (Google Play Store)

1. **Install Capacitor & add the Android platform** (one-time setup):
   ```bash
   npm install @capacitor/core @capacitor/status-bar @capacitor/splash-screen @capacitor/keyboard
   npm install -D @capacitor/cli @capacitor/android
   npx cap add android
   ```
2. **Sync the latest production web build into Android**:
   ```bash
   npm run cap:sync
   npm run cap:android
   ```
3. **Configure App Signing & Deep Links**:
   - In Google Play Console → **Setup → App signing**, copy your **SHA-256 certificate fingerprint**.
   - Paste it into `public/.well-known/assetlinks.json` (replacing `REPLACE_WITH_GOOGLE_PLAY_APP_SIGNING_SHA256_FINGERPRINT`) and redeploy Web hosting so Ghost Race (`?ghost=...`) and Blueprint (`?bp=...`) links open directly in the Android app.
4. **Build & upload the release AAB**:
   - In Android Studio: **Build → Generate Signed Bundle / APK → Android App Bundle (`.aab`)**.
   - Upload to Google Play Console (Internal Testing → Production), complete the Data Safety form (no ad SDKs, no tracking), and configure the 6 one-time managed in-app products (`<= $4.99`).

---

## 4. Build & Submit iOS App (Apple App Store)

1. **Add the iOS platform** (requires macOS with Xcode):
   ```bash
   npm install -D @capacitor/ios
   npx cap add ios
   npm run cap:sync
   npm run cap:ios
   ```
2. **Configure Signing, Capabilities & Universal Links**:
   - In Xcode, select the `App` target → set Bundle Identifier to `com.rechess.studio` and select your Apple Developer Team.
   - Under **Signing & Capabilities**, add **In-App Purchase** and **Associated Domains** (`applinks:your-rechess-domain.com`).
   - Replace `REPLACE_WITH_APPLE_TEAM_ID` in `public/.well-known/apple-app-site-association` and redeploy Web hosting (served with `Content-Type: application/json`).
3. **App Store Review Compliance Checklist**:
   - **Restore Purchases** button is built into the Store header (Guideline 3.1.1).
   - **Sign in with Apple** enabled alongside Google sign-in (Guideline 4.8).
   - **Account deletion** accessible from Account settings (Guideline 5.1.1(v)).
   - **Non-consumable one-time IAPs only** (`<= $4.99`, zero subscriptions, zero ads).
4. **Archive & upload IPA**:
   - In Xcode: **Product → Archive → Distribute App → App Store Connect**.
   - Create the 6 Non-Consumable IAPs in App Store Connect and submit for review.

---

## 5. Wire RevenueCat for Unified Web + Play + App Store Billing (`$0` up to `$2.5k/mo`)

RevenueCat's Free Tier costs **$0/month up to $2,500 MTR** and normalizes receipts from **Web Billing**, **Google Play Billing**, and **Apple StoreKit 2** into a single webhook.

1. **Create a RevenueCat Project** and connect:
   - **Google Play** (Service Account JSON with Financial + App Permissions)
   - **App Store Connect** (In-App Purchase Key `.p8` + App Store Shared Secret)
   - **Web Billing** (Stripe / Paddle checkout links for Web players)
2. **Map the 6 Non-Consumable SKUs (all `<= $4.99`)**:
   | Re:Chess SKU ID | Store Product ID | Price |
   | --- | --- | --- |
   | `club-pass-lifetime` | `rechess_club_pass_lifetime` | `$3.99` |
   | `cosmetics-vault-lifetime` | `rechess_cosmetics_vault_lifetime` | `$4.99` (`$2.99` w/ Club or Pack credit) |
   | `pack-cozy-cabin` | `rechess_pack_cozy_cabin` | `$1.99` |
   | `pack-tournament-pro` | `rechess_pack_tournament_pro` | `$1.99` |
   | `pack-midnight-neon` | `rechess_pack_midnight_neon` | `$2.49` |
   | `pack-royal-marble` | `rechess_pack_royal_marble` | `$2.49` |
3. **Use Firebase `uid` as the RevenueCat `app_user_id`**:
   - When a player signs in on Web, Android, or iOS, log them into RevenueCat with `profile.uid`.
4. **Connect the Webhook to Cloud Functions**:
   - In RevenueCat → **Project Settings → Integrations → Webhooks**:
     - **URL**: `https://<region>-<project-id>.cloudfunctions.net/verifyPurchaseWebhook`
     - **Authorization Header / Signing Secret**: match `REVENUECAT_WEBHOOK_SECRET`
   - Every completed purchase on Web, Google Play, or Apple App Store triggers `verifyPurchaseWebhook`, verifies the HMAC signature, checks `processedTransactions/{txId}` for idempotency, and atomically updates `users/{uid}.entitlements`.
   - Players who switch devices simply sign in or tap **Restore Purchases** in the Cosmetics Workshop to pull their server-verified entitlements immediately.
