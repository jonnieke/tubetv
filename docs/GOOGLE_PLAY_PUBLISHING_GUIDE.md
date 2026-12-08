# TubeTV Google Play Store Publishing Guide (Android TWA)

This guide walks you step-by-step through publishing **TubeTV** (`ke.co.tube.twa`) on the Google Play Store as a tiny (`< 2 MB`) Trusted Web Activity (TWA) app that stays automatically in sync with `https://www.tube.co.ke`.

---

## Step 1: Create Your Google Play Developer Account (One-Time \$25)
1. Go to [play.google.com/console](https://play.google.com/console).
2. Register an **Organization** account (recommended for TubeTV / Onfon Media) or Personal account and pay the one-time **\$25** registration fee.
3. Click **Create app**:
   - **App name:** `TubeTV`
   - **Default language:** English (United Kingdom) or English (United States)
   - **App or game:** App
   - **Free or paid:** Free

---

## Step 2: Generate the Signed `.aab` Upload Bundle (1 Command)
Open PowerShell inside your `tubetv-main` folder and run:

```powershell
.\android-twa\build-play-bundle.ps1
```

- On the first run, Bubblewrap will ask to install the Android SDK & Java JDK automatically — press **Y**.
- It will ask you to create an upload keystore password (`android-twa\android.keystore`). **Save this password safely** (never commit `android.keystore` to Git!).
- When finished, it outputs **`android-twa\app-release-bundle.aab`** (`< 2 MB`).

---

## Step 3: Link Your Domain (Removes the Chrome Address Bar)
So the Play Store app opens 100% full-screen with zero browser bar:
1. Upload `app-release-bundle.aab` to **Testing → Internal testing** in Google Play Console.
2. In Play Console, go to **Setup → App signing**.
3. Copy the **SHA-256 certificate fingerprint** under **App signing key certificate** (looks like `AA:BB:CC:...`).
4. Paste it into `public/.well-known/assetlinks.json` (replacing `REPLACE_WITH_GOOGLE_PLAY_APP_SIGNING_SHA256_FINGERPRINT`) and redeploy `tube.co.ke`.
5. Verify it is live by visiting `https://www.tube.co.ke/.well-known/assetlinks.json` (must return `200 OK` JSON).

---

## Step 4: Store Listing & Google Play Billing Compliance
- **Store Listing Assets:**
  - App icon: `public/icon-512.png` (`512×512`)
  - Feature graphic: `1024×500` TubeTV Cinema / Micro Drama banner
  - Screenshots: 4–6 mobile phone screenshots of `/` (Micro Dramas), `/movies`, and the vertical player
  - Privacy Policy URL: `https://www.tube.co.ke/privacy`
- **Important Google Play Payments Policy:**
  - Google Play allows **free content** (Ep 1–2 Micro Dramas, Shorts) and **existing pass restore** inside a Play Store app.
  - If you sell digital subscriptions *directly inside* the Play Store app, Google requires enabling **Google Play Billing** (15% fee on your first \$1M/year) — OR operating the Play Store app in **Reader / Companion Mode** where viewers sign in or restore their web pass purchased on `tube.co.ke`. Let your engineer know which mode you prefer before submitting for Production review.

---

## Step 5: Submit for Review
1. Complete the **App content** questionnaires (IARC content rating, Data Safety, Ads declaration).
2. Promote your tested release to **Production** (select **Kenya** + **United States, United Kingdom, Canada, Europe, East Africa** for Diaspora reach).
3. Google Play review typically completes in **2–5 business days**. Every future web update on `tube.co.ke` updates the Android app automatically!
