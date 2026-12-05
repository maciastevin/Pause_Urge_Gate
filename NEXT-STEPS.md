# Pause — status and next steps

_Last updated: 2026-12-03 — **Pause 2.3.0** on branch `ship-ready`: $5 unlock with a 21-day trial, Android API 36, Play disclosure + upload-key signing, privacy/support site. **Launch steps: see SHIPPING.md.**_

Ship-readiness audit (2.3): https://claude.ai/artifact/E1zUqX1NseQ2YtmfYp8vaA

Four-lens audit (what 2.2.1 fixed, what's still open): https://claude.ai/artifact/HTQ3Xu9phwTavuz7RHaYDt

Recovery & bypass audit: https://claude.ai/artifact/PY4Y3APytehpC8fbCiWMy5

**Launch plan (12/3):** soft launch **Mon 12/28/2026** (Mac + Chrome via Lemon Squeezy, Android APK direct); public launch on Google Play + Chrome Web Store **~Jan 12–19, 2027**; iPhone/iPad Feb–Mar. Schedule and closed-test steps in SHIPPING.md.
**Original launch target: Mon 12/28/2026.** Day-by-day dev & test schedule: https://claude.ai/artifact/99rmjPVxGg81v9YgXJ5Ayr
Critical path: Google Play closed test (12 testers × 14 continuous days, required for new personal accounts) must start by 12/1; Apple Family Controls (Distribution) request should go in this week (approval takes days to a month+). Launch fallbacks: Windows = browser extension (Chrome/Edge); iOS = Safari Web Extension if Screen Time approval is late; Android = direct APK if Play isn't approved.

## Brand & UI ("Liquid glass")

Design canvas — brand sheet; phone: pause screen, Breathe, Affirmation, Challenge, Funny cats, You're out, Home; desktop: pause screen, home & settings, Mac menu bar: https://claude.ai/artifact/KUqasAfZeqHzQYYBGg5pbi
**Pause 2.0 implements this canvas** (shared UI in `browser-extension/gate/`; tokens at the top of `app.css`; windows ≥900px get the desktop layouts).
- **Look (owner loves it, keep it):** the shipped liquid-glass style is the brand. Frosted white cards (≈55% white, blur, soft lavender shadow) over a lavender → peach → mint wash, Sora bold headings, pill buttons. Same look on the pause screen and home.
- **Emoji stay (owner prefers them — more playful and inviting):** 🌬️ Breathe, 🎙️ Affirmation, 🧠 Challenge, 🐱 Funny cats, 🚨 Emergency exit, 🌿 You're out, 🔒 locked bar.
- **Funny cats:** keep the app's current generated cats — cartoon cats in dreamy lavender/space scenes (e.g. headphone cat with planets and music notes) + a cat fact, pink "Another one 😹" and mint "Smile first (1/3)" buttons. Owner prefers these to any other cat style.
- **Name/mark:** "Pause" in Sora; mark = rounded tile or circle with two rounded pause bars. Tagline: *Ride out the urge. It always passes.*
- **Colors:** Lavender #7c6ff0 (brand), Deep lavender #5b4dd6 / #3f33a8 (text-on-glass links, buttons), Peach #ffb38a, Pink #e5609f (cats button), Mint #2fbfa0 (wins; #1f8a72 for small marks), Exit red #d93a3f (Emergency Exit only), Ink #221d33. Dusk #17142a only for a dark mode.
- **Contrast:** ✅ done in 2.0 — secondary text #3a3452–#4a4466; pale buttons use deep lavender / deep mint text.
- **Discretion:** ✅ done in 2.0 — watch list hidden by default with a Show button; recent pauses say "Watched site / Watched app / Practice".
- **Desktop:** ✅ pause screen = headline + timer left, four big tiles right, keys 1–4 pick an activity, Esc = emergency exit; sidebar home with settings. 🟡 Mac menu bar is a standard menu ("I feel an urge — pause me now", Open/Watch list/Settings…), not yet the glass panel with protection switch and stats from the canvas.
- **Voice:** calm friend, no shame. "This will pass", "Pick a way through", "Nothing here is judging you". Never "Blocked", "Access denied", "You failed".
- **Principles:** a pause, not a wall (four ways through + exit); count wins, not slips (lead with pauses taken; a pause you exited still counts as catching the urge); quiet by default (slow motion, reduced-motion respected).

## 2.2 — what changed (from the recovery audit)

- **Built-in protection (hidden):** `gate/builtin/sites.txt` (~47.6k adult domains from StevenBlack's MIT porn-only list; refresh with `tools/update-builtin.sh`) and `gate/builtin/terms.txt` (roots/words/phrases; handles leetspeak, accents, spaced letters). Never shown in the UI; a hit is `builtin:<host>` or `builtin:search` and displays as "Watched site"/"A search". Recovery searches stay exempt. Turning it off goes through the settings lock. Ported to `PauseCore.kt` and `Core` in `main.swift` — keep all three in sync.
- **SafeSearch lock:** extension rewrites Google/Bing/DDG/Yahoo/Brave/Yandex searches and sets the `YouTube-Restrict: Strict` header; Mac rewrites the URL via AppleScript. Android relies on family DNS + the term list.
- **Adult-label detection (extension):** `adult-label.js` pauses any page with the RTA label or an adult `rating` meta tag.
- **Second layer, family DNS (Cloudflare `family.cloudflare-dns.com`):** Android shows live Private DNS status and copies the hostname + opens settings; Mac installs a `.mobileconfig` DNS profile; extension links to Chrome's Secure DNS.
- **Coverage gaps:** Mac watches Firefox (and Zen/LibreWolf/Waterfox) through Accessibility (closes the tab on a hit); extension warns when Incognito isn't allowed; Android posts one gentle notification if the accessibility service is switched off (`PauseCheckJob`, every ~15 min).
- **Quitting Pause on Mac** goes through the settings lock (menu "Quit Pause…" → Request quit → Apply when ready).
- **Pause moment:** urge rating 1–10 before and after ("8 → 3"); your if-then plan on the pause screen; "Text [person]" with a discreet prewritten message; high-risk hours double the pause.
- **Continue anyway** is now a short reflection (what are you really after?) and can be turned off in settings (turning it back on waits).
- **Lapses:** "I slipped" screen (no-shame copy, feelings, note, next step); stats lead with urges ridden out, this week, current stretch + longest (a slip never erases the record).
- **Get support screen:** SAMHSA 1-800-662-4357, 988, therapist directory, peer groups, honest "not treatment" note.
- **Setup checklist** on home: built-in on, one plan, a person to text, family DNS, notifications.

### 2.2 test steps
1. Android: install the APK, search Google for a slang term (not on your list) → pause. Search "porn addiction help" → no pause. Rate the urge, finish, rate again.
2. Android: Home › Built-in protection › "Copy address & open settings" → set Private DNS → back in Pause it should say "Family DNS is on ✓". Switch off Pause in Accessibility → within ~15 min a notification appears (allow notifications from the setup card first).
3. Mac: Google Images search in Safari/Vivaldi → URL gets `safe=active`. Open Firefox → home shows "Firefox needs one more step" → allow Accessibility → a watched site in Firefox gets paused. Menu › Quit Pause… → request waits.
4. Extension: reload unpacked; open an Incognito window without permission → home shows the warning.

## Where things stand

| Piece | Status | Get it |
| --- | --- | --- |
| **Mac app** (`mac/`) | ✅ v1.0.4 tested by owner on macOS + Vivaldi (sites caught, lock held). **v2.2.0** (built-in protection, SafeSearch, Firefox, DNS profile, recovery features) **not yet tested**. | Release `Pause-mac.zip` |
| **Android app** (`android/`) | 🟡 v1.1.0 tested 11/28: worked, but searches weren't caught and Back/Recents still worked mid-pause. Fixed in v1.2.0. Glass look confirmed on phone 11/28 — owner likes it. 11/29: Strict lock trapped the screen behind the "Still pausing" cover (needed a reboot) → fixed in 2.0.3. **v2.2.0** (built-in lists, Private DNS setup, off-notification, recovery features) **not yet tested**. | `releases/latest/download/Pause.apk` |
| **Browser extension** (`browser-extension/`) | ✅ v2.2.0 gate UI verified in headless Chrome (no errors); SafeSearch/RTA/YouTube need a real-browser check. Works in Chrome/Edge/Brave/Arc/Vivaldi via Load unpacked. | Release `Pause-browser-extension.zip` |
| **iPhone / iPad** | ❌ Not started. | — |

Every push to `main` builds all three and publishes a GitHub release (`.github/workflows/build.yml`).

### Mac install / update (one line, Terminal)
```
pkill -x Pause; cd /tmp && curl -sL -o Pause-mac.zip https://github.com/maciastevin/Pause_Urge_Gate/releases/latest/download/Pause-mac.zip && rm -rf Pause.app && ditto -xk Pause-mac.zip . && rm -rf /Applications/Pause.app && mv Pause.app /Applications/ && xattr -dr com.apple.quarantine /Applications/Pause.app && open /Applications/Pause.app
```
Debug: `cat ~/Library/Logs/Pause.log`; crash reports in `~/Library/Logs/DiagnosticReports/Pause-*.ips`.

## Next steps (in order)

1. **Look over Pause 2.0** on each device against the design canvas: light + dark, the new
   Appearance setting (Auto/Light/Dark), desktop layout on the Mac, new icons, Mac menu, Android pause cover.
2. **Test 2.2** (steps above), then the older checks: **Android** (install the APK over the old one):
   - Search for a watched word in Chrome, the Google app, X or YouTube → a pause should start.
     A search like "how to quit porn" should *not* trigger it.
   - Turn on **App pinning** (Settings › Security › App pinning, ideally with "Ask for PIN
     before unpinning"), then turn on **Strict lock** in Pause settings. During a pause you
     should see the pause screen (not "Still pausing") and Back / Home / Recents should do nothing.
   - Without Strict lock: pressing Home/Recents mid-pause should show the "Still pausing" cover instantly.
   - Watched apps (X, Reddit…) should start a pause when opened.
   - **Settings lock:** remove an old watch-list entry → it lands in "Waiting changes" (30 min),
     then Apply works. Add something and remove it within 10 min → gone at once. After a real
     pause, nothing can be loosened for 1 hour.
   - Debug: `adb logcat | grep -i pause` with the phone on USB.
3. **Test Mac v2.1.0** — Google search for a watched word in Vivaldi/Safari → pause. Try keys 1–4
   and Esc on the pause screen. Install/update with the one-liner above.
4. **Move development to Claude Code on the Mac** — it can build, run, read logs and crash
   reports directly. `git clone https://github.com/maciastevin/Pause_Urge_Gate && cd Pause_Urge_Gate && claude`
5. **Mac polish**
   - Menu-bar glass panel from the canvas (protection switch, stats, "pause me now").
   - Search boxes inside Mac apps aren't watched (only browser addresses/search URLs).
   - ✅ Firefox covered in 2.2 via Accessibility (verify on a real Mac; AX tree can change between Firefox versions).
   - Watched *apps* on Mac (like Android's list) — watch frontmost bundle id.
   - Signing + notarization (Apple Developer account, $99/yr) so Automation permission
     survives updates and Gatekeeper stops warning.
6. **Shared stats** — Mac app, extension and phone keep separate stats/fall timers.
   Decide: keep separate, or sync (needs a small backend or iCloud/Drive file).
7. **iPhone / iPad** — needs Xcode + Apple Developer account + FamilyControls
   (Screen Time) entitlement request to Apple (takes days–weeks; apply early).
   Reuse `browser-extension/gate/` as the UI in a WKWebView.
8. **Sell it ($5 one-time)** — Play Store: accessibility-service apps need a policy
   declaration + video; Mac: notarized download (Gumroad/Lemon Squeezy) or Mac App Store
   (App Store requires sandboxing — would need a different blocking approach).

## Known limits / decisions
- Android reads the address bar of Chrome, Samsung Internet, Firefox, Brave, Edge, Opera,
  Vivaldi, Kiwi, DuckDuckGo. Android 13+ sideloads need *Allow restricted settings* before
  the Accessibility toggle works.
- Watch-list keywords and site names ("pornhub" for pornhub.com) are matched in addresses **and searches**.
  Searches containing recovery words (quit, stop, addiction, recovery, therapy, relapse…) are never blocked.
- Android search catching only watches fields that look like search/address boxes (id, hint or
  class mentions search/query/url…), so typing in chats/messages isn't affected.
- "Continue anyway" after a finished pause = 10-minute pass for that site/app.
- During an Android pause, Settings is covered too (so protection can't be switched off
  mid-pause). Phone/dialer stays reachable.
- Android can't fully disable Back/Home/Recents for a normal app; **Strict lock** uses Android
  screen pinning (user can still unpin deliberately by holding Back + Recents; a PIN makes that harder).
- Breathe is six 4-2-4 breaths (per the design board); Challenge takes the on-screen keypad or keyboard;
  Affirmation highlights words as they're heard, with "Type it instead" as the no-mic path.
- **Settings lock (2.1):** stricter changes apply at once; loosening (remove a site/word/app, fall timer
  or Strict lock off, shorter pauses, weaker lock) is held for *Wait before loosening* (default 30 min)
  and then needs an **Apply** tap within 24 h. After a real pause (not practice) nothing can be loosened
  for *Lock after a pause* (default 1 h). Items added in the last 10 min (no pause since) can be removed
  at once. Limit: it can't stop someone uninstalling the app/extension or switching off Accessibility
  outside a pause.
- Glass falls back to solid tiles when the system asks for reduced transparency; motion stops with reduced motion.

## Code map
- `browser-extension/gate/` — the shared pause UI + `core.js` logic (single source of truth;
  Android copies it at build time, Mac bundles it, extension uses it directly).
- `android/app/src/main/java/app/pause/urgegate/UrgeWatchService.kt` — blocker service.
- `mac/Sources/main.swift` — menu-bar app; `mac/build.sh` builds it.
- `client/`, `server/` — original Muse prototype (reference only).
