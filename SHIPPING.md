# Shipping Pause 2.3 (launch target Mon 12/28/2026)

Price: **$5 once** ($4.99 store tier) with a **21-day free trial** built into the app.
After the trial, protection, built-in lists, Breathe, Emergency exit, Get support, Text someone,
slips and the settings lock stay free. Affirmation, Challenge, Funny cats, if-then plans and stats
unlock with the purchase. One purchase per store:

| Platform | Where it's sold | How the unlock works |
| --- | --- | --- |
| Android | Google Play | In-app product `pause_unlock` (one-time, non-consumable). Restored automatically on reinstall. |
| iPhone / iPad | Apple App Store | Not built yet (see "iOS" below). StoreKit non-consumable `pause_unlock`. |
| Mac app + browser extension | Lemon Squeezy | One license key unlocks both. Paste it in Settings › Pause license. |

## 1. Things only you can do (accounts, money, keys)

- [ ] **Support email.** Replace `SUPPORT_EMAIL` in `docs/privacy.html` and `docs/support.html`.
- [ ] **Turn on GitHub Pages:** repo Settings › Pages › Deploy from branch › `main` / `/docs`.
      Site: https://maciastevin.github.io/Pause_Urge_Gate/ (privacy policy at `/privacy.html`,
      support at `/support.html`). The Android disclosure screen links to the privacy page.
- [ ] **Google Play developer account** ($25 once). New personal accounts must run a closed test
      with at least 12 testers for 14 days before production. That alone pushes Play past 12/28
      unless it already started; ship the direct APK in the meantime.
- [ ] **Play upload key.** Make one on your Mac:
      `keytool -genkeypair -v -keystore pause-upload.jks -keyalg RSA -keysize 2048 -validity 10000 -alias pause`
      then add repo secrets `PAUSE_UPLOAD_KEYSTORE_B64` (`base64 -i pause-upload.jks`),
      `PAUSE_UPLOAD_STORE_PASSWORD`, `PAUSE_UPLOAD_KEY_ALIAS` (`pause`), `PAUSE_UPLOAD_KEY_PASSWORD`.
      Keep the .jks file and passwords somewhere safe. CI then signs `Pause-play.aab` (Actions run › Artifacts › play-bundle).
- [ ] **Play product:** Monetize › In-app products › create `pause_unlock`, one-time, $4.99, active.
- [ ] **Lemon Squeezy store:** product "Pause for Mac + Chrome", $5, license keys **on**, activation
      limit 3–5. Paste the checkout link into `BUY_URL` and the product id into `LS_PRODUCT_ID`
      at the top of `browser-extension/gate/app.js`.
- [ ] **Apple Developer Program** ($99/yr) — needed for notarizing the Mac app and for the App Store.
- [ ] **Chrome Web Store developer account** ($5 once).
- [ ] **Business details:** SunBranch LLC as the seller on each store (tax and bank forms).

## 2. Google Play listing

- **App name:** Pause: Ride Out Urges
- **Short description (80):** A calm 5-minute pause when an urge pulls you toward adult content.
- **Full description:**
  When an urge pulls you toward adult content, Pause steps in for a few minutes and gives you four calm
  ways through: breathe with a pulsing orb, say an affirmation out loud, solve a quick challenge, or
  watch funny cats. Urges rise, peak and fall. Pause gives them the time.

  • Built-in protection: Pause already knows tens of thousands of adult sites and searches, slang
    included, so you never have to type them.
  • A pause, not a wall: an Emergency Exit to a safe page, and a fall timer that grows if you come
    straight back.
  • Plans for hard moments: if-then plans, high-risk hours, a one-tap text to someone you trust.
  • Settings lock: making Pause stricter works right away; loosening it waits, so a decision made in
    the moment can't undo one made calmly.
  • No shame: count the urges you ride out. A slip never erases your progress.
  • Private: no account, no tracking, no ads. Everything stays on your phone.

  Try everything free for 21 days. After that, protection, Breathe and Emergency Exit stay free;
  the rest unlocks for $4.99, once. No subscription.

  Pause is a tool for riding out urges, not treatment. It works best alongside a counselor, a group,
  or people you trust.
- **Category:** Health & Fitness · **Content rating:** answer the questionnaire honestly (the app
  contains no sexual content; it references adult content only to block it).
- **Privacy policy URL:** https://maciastevin.github.io/Pause_Urge_Gate/privacy.html

### Accessibility API declaration (Play Console › App content › Accessibility API)
- Pause is **not** an accessibility tool (`isAccessibilityTool="false"` is set).
- Core feature: "Pause helps adults avoid adult content during an urge. The Accessibility service
  reads the browser address bar, the text typed into search boxes and the name of the app in front,
  compares them on the device with the user's watch list and a built-in list, and shows a full-screen
  pause when they match. No data leaves the device."
- Prominent disclosure: shown in the app before the user is sent to Accessibility settings
  ("How Pause uses Accessibility" → "I agree, open Accessibility settings").
- **Video:** record a 30–60 s screen capture: open Pause › Turn on protection › disclosure › agree ›
  enable Pause in Accessibility › search a watched word in Chrome › pause appears › Breathe.

### Data safety form
- Data collected: **none**. Data shared: **none**. (Everything stays on the device; purchases are
  handled by Google Play.)
- Data encrypted in transit: not applicable (no data sent). Users can request deletion: uninstalling
  deletes everything.

### Other Play items
- Target API 36 ✅ (required for new apps since Aug 31 2026). Billing Library 8 ✅.
- Permissions to explain if asked: RECORD_AUDIO (Affirmation, spoken words checked on the device),
  POST_NOTIFICATIONS (one reminder if protection is switched off), RECEIVE_BOOT_COMPLETED (keeps that
  reminder check scheduled after a restart).

## 3. Chrome Web Store listing

- **Single purpose:** "Pauses the user for a few minutes, with calming activities, when they open
  adult websites or search for adult content."
- **Permission justifications:**
  - `webNavigation`, `tabs`: see the address of a page being opened, to pause watched sites.
  - `storage`: keep the watch list, settings and history on the device.
  - `declarativeNetRequest` + YouTube hosts: ask YouTube for Restricted Mode (SafeSearch lock).
  - Content script on all sites: checks only whether a page labels itself as adult content
    (the RTA label or an adult rating tag).
  - `api.lemonsqueezy.com`: activate a purchased license key.
- **Remote code:** none. **Data use:** no data collected.
- Upload `Pause-browser-extension.zip` from the latest release.

## 4. Mac app (direct download via Lemon Squeezy)

- The Mac app can't go in the Mac App Store as built: it reads browser tabs through AppleScript and
  Accessibility, which App Store sandboxing doesn't allow. Sell it as a notarized download.
- With the Apple Developer account: create a **Developer ID Application** certificate, then add a
  signing + `notarytool` step to `mac/build.sh` (CI secrets for the certificate and an app-specific
  password). Until then, buyers must right-click › Open the first time.
- Put the notarized `Pause-mac.zip` and the extension zip as the Lemon Squeezy product files.

## 5. iOS / iPadOS (App Store) — not built yet

- Fastest path: an iOS app that hosts the same gate UI, plus a **Safari Web Extension** reusing
  `browser-extension/` for Safari on iPhone and iPad; StoreKit 2 non-consumable `pause_unlock` with the
  same 21-day trial in the app. Screen Time (FamilyControls) blocking needs Apple's entitlement
  approval and takes longer; apply now.
- App Store: Health & Fitness, privacy label "Data Not Collected". Answer the age-rating questions
  honestly (the app shows no adult content); expect reviewer questions about blocking, and reuse the
  disclosure copy above.
- Realistic timing: after 12/28. Launch with Android APK/Play, Mac and Chrome first.

## 6. Before you press publish

- [ ] Install 2.3 on your phone and Mac; run the test steps in NEXT-STEPS.md.
- [ ] Buy your own unlock once on each store (Play license testers get free test purchases).
- [ ] Set the trial clock forward on a test device to confirm the locked state looks right.
- [ ] Merge `ship-ready` to `main` (publishes the GitHub release).
