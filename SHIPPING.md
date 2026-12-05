# Shipping Pause 2.3

## Schedule (two waves)

| When | What |
| --- | --- |
| By Mon 12/7 | Test 2.3 on phone + Mac, merge `ship-ready`. Open Google Play, Apple, Chrome Web Store and Lemon Squeezy accounts. Request a D-U-N-S number for the business behind Sun Branch Studios. Line up 15–20 testers. |
| 12/8–12/10 | Start the Google Play closed test (14 days, 12+ testers). Submit to the Chrome Web Store. Set up the Lemon Squeezy product. |
| **Mon 12/28 — soft launch** | Mac app + browser extension sold through Lemon Squeezy; Android APK as a direct download; beta testers become first users. |
| ~12/22–12/24 | Apply for Play production access once 14 days are complete (decision ~2 days, review up to ~7). |
| **Jan 12–19 — public launch** | Google Play + Chrome Web Store live (holiday reviews can run slow). |
| Feb–Mar | iPhone / iPad (Safari extension + StoreKit). |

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
      with at least 12 testers opted in for 14 days in a row before production (organization
      accounts skip this but need a D-U-N-S number, which can take up to 30 days).
      Step-by-step: section 2a below.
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
- [ ] **Publisher name: Sun Branch Studios.** Use it as the developer / seller name on Google Play,
      the App Store, the Chrome Web Store and Lemon Squeezy. On Play and Apple an *organization* account
      shows the registered legal name, so if Sun Branch Studios isn't the legal name of the business,
      register it as a DBA (trade name) first or the stores will show the legal name instead.
      Tax and bank forms go under the legal business.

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

### 2a. Closed test (new personal accounts)

1. Play Console › **Create app** (name "Pause: Ride Out Urges", app, paid/free = **Free** — the $5 is an in-app product).
2. Finish the setup tasks on the app dashboard: privacy policy URL, app access, ads (none),
   content rating, target audience (18+), data safety, Accessibility declaration, store listing.
   Releases can't be reviewed until these are done.
3. **Test and release › Testing › Closed testing › Create track** (or use the default "Closed testing - Alpha").
4. **Testers** tab: create an email list and add 15–20 Gmail addresses (the Google accounts they use
   on their phones). Save, then copy the **opt-in link**.
5. **Create release**: upload `Pause-play.aab` (Actions run › Artifacts › play-bundle, after the upload-key
   secrets are added), accept Play App Signing, add release notes, **Review** › **Start rollout to Closed testing**.
   Google reviews the first test release (often hours to a few days).
6. Send testers the opt-in link: they tap **Become a tester**, then install Pause from the Play link on that page.
   They must stay opted in for 14 days straight, so ask them to keep it installed and open it a few times.
7. Optional: **Setup › License testing** — add your own Gmail so you can test the $4.99 unlock without being charged.
8. Day 14+: **Dashboard › Apply for production** and answer the questions about the test (what testers found,
   what you changed). Keep notes of feedback as it comes in — Google asks about it.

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
