/* Pause — gate UI. Runs as the browser extension page, inside the Android
 * app's WebView, or as a plain web page (preview mode). */
(function () {
  "use strict";
  const C = window.PauseCore;
  const $app = document.getElementById("app");

  /* ------------------------------- platform ------------------------------- */

  const Platform = (function () {
    const N = window.PauseNative;
    if (N) {
      const kind = N.platform ? String(N.platform()) : "android";
      const mac = kind === "mac";
      return {
        kind: kind,
        load: async () => { try { return JSON.parse(N.load() || "null"); } catch (e) { return null; } },
        save: async (s) => N.save(JSON.stringify(s)),
        openSafe: (url) => { N.openUrl(url); if (mac) N.close(); },
        emergency: (url) => N.openUrl(url),
        continueTo: (url) => { N.openUrl(/^https?:/i.test(url) ? url : "https://" + url); N.close(); },
        close: () => N.close(),
        setLocked: (b) => N.setLocked(!!b),
        protectionOn: () => !!N.isProtectionOn(),
        openProtection: () => N.openProtectionSettings(),
        nativeListen: N.canListen && N.canListen() ? () => N.listen() : null,
        stopListen: N.stopListening ? () => N.stopListening() : null,
        practice: mac && N.practice ? () => N.practice() : null,
        openHome: mac && N.openHome ? () => N.openHome() : null,
        onChange: mac ? (fn) => { window.__pauseOnChange = fn; } : null,
        listApps: N.listApps ? () => { try { return JSON.parse(N.listApps() || "[]"); } catch (e) { return []; } } : null,
        openApp: N.openApp ? (pkg) => { N.openApp(pkg); N.close(); } : null,
        openPinning: N.openPinningSettings ? () => N.openPinningSettings() : null,
        dnsStatus: N.dnsStatus ? () => String(N.dnsStatus()) : null,
        openDns: N.openDnsSettings ? (host) => N.openDnsSettings(host) : null,
        installDnsProfile: N.installDnsProfile ? () => N.installDnsProfile() : null,
        sendText: N.sendText ? (phone, body) => N.sendText(phone, body) : null,
        canNotify: N.canNotify ? () => !!N.canNotify() : null,
        askNotify: N.askNotify ? () => N.askNotify() : null,
        firefoxStatus: N.firefoxStatus ? () => String(N.firefoxStatus()) : null,
        openAccessibility: N.openAccessibility ? () => N.openAccessibility() : null,
        quit: N.quit ? () => N.quit() : null,
        version: N.version ? () => String(N.version()) : null,
        // Android: Google Play billing. Mac: Lemon Squeezy license key checked natively.
        purchase: N.purchase ? () => N.purchase() : null,
        restorePurchases: N.restorePurchases ? () => N.restorePurchases() : null,
        restoreQuiet: N.restoreQuiet ? () => N.restoreQuiet() : null,
        activateLicense: N.activateLicense ? (key) => new Promise((resolve) => { window.__pauseLicense = resolve; N.activateLicense(key); }) : null,
      };
    }
    const ch = typeof chrome !== "undefined" ? chrome : null;
    if (ch && ch.storage && ch.storage.local && ch.runtime && ch.runtime.id) {
      return {
        kind: "extension",
        load: () => ch.storage.local.get("state").then((r) => r.state || null),
        save: (s) => ch.storage.local.set({ state: s }),
        openSafe: (url) => { location.href = url; },
        emergency: (url) => { ch.tabs.create({ url: url, active: true }); },
        continueTo: (url) => { location.href = url; },
        close: () => window.close(),
        setLocked: () => {},
        protectionOn: () => true,
        openProtection: () => {},
        nativeListen: null,
        onChange: (fn) => ch.storage.onChanged.addListener((c, area) => { if (area === "local" && c.state) fn(); }),
        incognito: () => ch.storage.local.get("env").then((r) => (r.env ? r.env.incognitoAllowed : null)),
        openExtensions: () => ch.tabs.create({ url: "chrome://extensions/?id=" + ch.runtime.id }),
        activateLicense: (key) => lemonActivate(key, "Browser extension"),
        version: () => ch.runtime.getManifest().version + " (browser extension)",
      };
    }
    return {
      kind: "web",
      load: async () => { try { return JSON.parse(localStorage.getItem("pause-state") || "null"); } catch (e) { return null; } },
      save: async (s) => { try { localStorage.setItem("pause-state", JSON.stringify(s)); } catch (e) {} },
      openSafe: (url) => { location.href = url; },
      emergency: (url) => { try { window.open(url, "_blank", "noopener"); } catch (e) {} },
      continueTo: (url) => { location.href = /^https?:/i.test(url) ? url : "https://" + url; },
      close: () => window.close(),
      setLocked: () => {},
      protectionOn: () => false,
      openProtection: () => {},
      nativeListen: null,
    };
  })();


  /* --------------------------------- data --------------------------------- */

  const AFFIRMATIONS = [
    "This feeling is loud, but it is not in charge. I can wait it out.",
    "I am stronger than this urge. It will pass, and I will still be proud tomorrow.",
    "I choose the life I actually want, not the five minutes I would regret.",
    "This feeling is temporary. My goals are not.",
    "Every urge I ride out makes the next one weaker.",
    "I am the kind of person who keeps promises to myself.",
  ];
  const CAT_LINES = [
    ["🐈", "Cats can rotate their ears 180 degrees. Use yours to listen to literally anything else for the next few minutes."],
    ["🐱", "This cat just tried to fit in a box half its size for 20 minutes. It also had a plan it didn't think through."],
    ["😹", "A group of cats is called a clowder. A group of bad decisions is called 'just one quick look.'"],
    ["🐾", "Cats sleep 70% of their lives. Even they pace themselves better than an urge does."],
    ["🙀", "This cat knocked a cup off a table while keeping eye contact. Zero shame. Be the cat: walk away like you meant it."],
    ["😼", "A cat's brain is 90% similar to yours. The other 10% is pure confidence you don't need that tab open."],
  ];
  const PATHS = {
    breathe: { label: "Breathe", emoji: "🌬️", blurb: "Slow everything down" },
    affirmation: { label: "Affirmation", emoji: "🎙️", blurb: "Say it out loud" },
    challenge: { label: "Challenge", emoji: "🧠", blurb: "Math that fights back" },
    cats: { label: "Funny cats", emoji: "🐱", blurb: "Emergency joy" },
  };
  const PATH_KEYS = ["breathe", "affirmation", "challenge", "cats"];

  /* ----- store settings: fill these in when the Lemon Squeezy product exists (see SHIPPING.md) ----- */
  const BUY_URL = ""; // Lemon Squeezy checkout link for the Mac app + extension license, e.g. https://pause.lemonsqueezy.com/buy/xxxx
  const LS_PRODUCT_ID = 0; // Lemon Squeezy product id; keys from other products are refused when set
  const PLAY_URL = "https://play.google.com/store/apps/details?id=app.pause.urgegate";
  const SITE_URL = "https://maciastevin.github.io/Pause_Urge_Gate/";
  const PUBLISHER = "Sun Branch Studios";

  async function lemonActivate(key, instanceName) {
    try {
      const body = new URLSearchParams({ license_key: key.trim(), instance_name: instanceName });
      const r = await fetch("https://api.lemonsqueezy.com/v1/licenses/activate", { method: "POST", headers: { Accept: "application/json" }, body: body });
      const j = await r.json();
      if (!j.activated) return { ok: false, error: j.error || "That key didn't work." };
      if (LS_PRODUCT_ID && j.meta && Number(j.meta.product_id) !== LS_PRODUCT_ID) return { ok: false, error: "That key is for a different product." };
      return { ok: true, instance: j.instance ? j.instance.id : "" };
    } catch (e) {
      return { ok: false, error: "Couldn't reach the license server. Check your connection and try again." };
    }
  }
  const FEELINGS = ["Lonely", "Stressed", "Bored", "Tired", "Wired", "Sad", "Angry", "Anxious", "Rejected", "Celebrating"];
  const DNS_HOST = "family.cloudflare-dns.com";
  const PLAN_WHEN = ["I'm in bed with my phone", "I'm home alone", "I'm bored or putting off work", "I'm stressed after a hard day", "I can't sleep", "I'm scrolling social media"];
  const PLAN_THEN = ["put my phone in another room", "go for a 10-minute walk", "text someone I trust", "take a shower", "do 20 push-ups", "open a book instead"];
  const SUPPORT = [
    { title: "SAMHSA National Helpline", line: "1-800-662-4357", href: "tel:18006624357", note: "Free, confidential, 24/7. Treatment referrals and information. You can also text your ZIP code to 435748." },
    { title: "988 Suicide & Crisis Lifeline", line: "Call or text 988", href: "tel:988", note: "Any time, day or night. Shame after a slip can get heavy. You don't have to carry it alone." },
    { title: "Find a therapist", line: "Psychology Today directory", href: "https://www.psychologytoday.com/us/therapists/sex-addiction", note: "Filter for sex addiction or compulsive sexual behavior. Cognitive behavioral therapy (CBT) has the most early evidence." },
    { title: "Peer support groups", line: "SAA · SA · SMART Recovery", href: "https://saa-recovery.org/", note: "Free meetings, in person and online. SMART Recovery is a secular option: smartrecovery.org." },
  ];

  const ICON = {
    back: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>',
    lock: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
    eye: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
    mic: '<svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0"/><path d="M12 18v3"/></svg>',
  };

  const CAT_SVG = `<svg viewBox="0 0 320 250" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Cartoon orange cat wearing headphones, bopping to music among stars and a planet">
<ellipse cx="60" cy="40" rx="60" ry="16" fill="#f3b6d6" opacity=".45"/><ellipse cx="260" cy="60" rx="70" ry="18" fill="#ffd2b8" opacity=".4"/>
<ellipse cx="40" cy="230" rx="90" ry="30" fill="#d9c9ff" opacity=".5"/><ellipse cx="280" cy="225" rx="90" ry="34" fill="#bfeedd" opacity=".55"/>
<circle cx="40" cy="90" r="2" fill="#fff"/><circle cx="230" cy="30" r="2" fill="#fff"/><circle cx="300" cy="120" r="2" fill="#fff"/><circle cx="30" cy="160" r="1.6" fill="#fff"/><circle cx="200" cy="215" r="1.6" fill="#fff"/>
<path d="M60 112l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" fill="#fff"/><path d="M262 140l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" fill="#fff"/>
<circle cx="268" cy="78" r="15" fill="#ffd27a"/><ellipse cx="268" cy="78" rx="28" ry="7" fill="none" stroke="#fff3d6" stroke-width="3" transform="rotate(-12 268 78)"/>
<path d="M92 72v20a5 5 0 1 1-3-4.6V72z" fill="#fff"/><path d="M218 78v18a5 5 0 1 1-3-4.6V82l14-4v14a5 5 0 1 1-3-4.6V74z" fill="#fff"/>
<g class="bop">
<path d="M196 172q30-10 22-40" stroke="#f4a261" stroke-width="16" fill="none" stroke-linecap="round"/>
<ellipse cx="150" cy="190" rx="56" ry="44" fill="#f4a261"/>
<ellipse cx="128" cy="232" rx="14" ry="8" fill="#ffd2a6"/><ellipse cx="172" cy="232" rx="14" ry="8" fill="#ffd2a6"/>
<path d="M112 98l-6-34 30 20z" fill="#f4a261"/><path d="M188 98l6-34-30 20z" fill="#f4a261"/><path d="M114 92l-3-20 16 12z" fill="#ffb3c7"/><path d="M186 92l3-20-16 12z" fill="#ffb3c7"/>
<ellipse cx="150" cy="128" rx="54" ry="46" fill="#f7ac6b"/>
<path d="M136 90q4 10 0 18M150 86q4 10 0 18M164 90q4 10 0 18" stroke="#e08a45" stroke-width="4" fill="none" stroke-linecap="round"/>
<path d="M98 128q0-62 52-62t52 62" stroke="#2b2650" stroke-width="7" fill="none"/>
<rect x="88" y="116" width="18" height="30" rx="9" fill="#2b2650"/><rect x="194" y="116" width="18" height="30" rx="9" fill="#2b2650"/><rect x="92" y="120" width="8" height="22" rx="4" fill="#5ed3b3"/><rect x="200" y="120" width="8" height="22" rx="4" fill="#5ed3b3"/>
<path d="M124 128q8-9 16 0M160 128q8-9 16 0" stroke="#221d33" stroke-width="3.5" fill="none" stroke-linecap="round"/>
<path d="M146 140l4 4 4-4z" fill="#e5737f"/><path d="M150 144q-6 8-12 3M150 144q6 8 12 3" stroke="#221d33" stroke-width="3" fill="none" stroke-linecap="round"/>
<circle cx="122" cy="146" r="6" fill="#ff9aa8" opacity=".55"/><circle cx="178" cy="146" r="6" fill="#ff9aa8" opacity=".55"/>
<path d="M112 144l-22-2M112 150l-20 6M188 144l22-2M188 150l20 6" stroke="#fff" stroke-width="2" stroke-linecap="round"/>
</g></svg>`;

  /* -------------------------------- helpers ------------------------------- */

  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const clock = (t) => Math.floor(t / 60) + ":" + String(t % 60).padStart(2, "0");
  const ago = (t) => {
    const m = Math.round((Date.now() - t) / 60000);
    if (m < 1) return "just now";
    if (m < 60) return m + " min ago";
    const h = Math.round(m / 60);
    if (h < 24) return h + " h ago";
    const d = new Date(t);
    const y = new Date(); y.setDate(y.getDate() - 1);
    if (d.toDateString() === y.toDateString()) return "Yesterday";
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  };
  const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9' ]/g, " ").replace(/'/g, "").split(/\s+/).filter(Boolean);
  const wordMatch = (target, said) => {
    const t = norm(target);
    const s = new Set(norm(said));
    return t.length ? t.filter((w) => s.has(w)).length / t.length : 0;
  };
  const params = new URLSearchParams(location.search);
  const isApp = (hit) => String(hit || "").indexOf("app:") === 0;
  const isPractice = (hit) => hit === "Practice run";
  const isBuiltin = (hit) => C.isBuiltinHit(hit);
  const mark = (size) => `<div class="mark ${size || ""}" aria-hidden="true"><i></i><i></i></div>`;
  const plural = (n, one, many) => n + " " + (n === 1 ? one : many);
  const isWide = () => window.matchMedia("(min-width: 900px)").matches;
  let lastScreen = "";
  /** Play the entrance animation only when moving to a different screen. */
  function entered(key) {
    if (key === lastScreen) return;
    lastScreen = key;
    $app.classList.add("enter");
    clearTimeout(entered.t);
    entered.t = setTimeout(() => $app.classList.remove("enter"), 600);
  }
  const confetti = () => ["#7c6ff0", "#ffb38a", "#5ed3b3", "#f06fa8", "#ffd166"].map((c, i) => `<span class="confetti" style="left:${12 + i * 18}%;background:${c};animation-delay:${i * 80}ms"></span>`).join("");

  function targetName(ap) {
    if (isApp(ap.hit)) {
      const pkg = ap.hit.slice(4);
      const a = (state.watchApps || []).find((x) => x.pkg === pkg);
      return a ? a.label : pkg;
    }
    if (isBuiltin(ap.hit) || !ap.target) return ap.target ? "this site" : "your search";
    return C.parseUrl(ap.target).host || "this site";
  }
  /** Short context for the desktop chip: "Vivaldi · reddit.com", "Search", "X". */
  function contextLabel(ap) {
    if (!ap || isPractice(ap.hit)) return "Practice run";
    if (isApp(ap.hit)) return targetName(ap);
    if (C.isSearchHit(ap.hit)) return "A search";
    if (ap.target && !C.match(ap.target, state.watch) && C.searchTerms(ap.target) && !isBuiltin(ap.hit)) return "A search";
    if (!ap.target) return "A search";
    if (isBuiltin(ap.hit)) return "Watched site";
    return C.parseUrl(ap.target).host || "Watched site";
  }
  function fmtMins(m) {
    m = Number(m) || 0;
    if (!m) return "off";
    if (m % 1440 === 0) return plural(m / 1440, "day", "days");
    if (m % 60 === 0) return plural(m / 60, "hour", "hours");
    return m + " min";
  }
  function untilText(t) {
    const m = Math.ceil((t - Date.now()) / 60000);
    if (m <= 0) return "now";
    if (m < 60) return m + " min";
    const h = Math.floor(m / 60);
    return h + " h" + (m % 60 ? " " + (m % 60) + " min" : "");
  }
  const SETTING_LABELS = {
    escalationEnabled: () => "Turn off the fall timer",
    strictLock: () => "Turn off Strict lock",
    pauseMinutes: (v) => `Shorten pauses to ${v} min`,
    lockDelayMinutes: (v) => `Wait before loosening: ${fmtMins(v)}`,
    afterPauseLockMinutes: (v) => `Lock after a pause: ${fmtMins(v)}`,
    builtinProtection: () => "Turn off built-in protection",
    safeSearch: () => "Turn off the SafeSearch lock",
    allowContinue: () => "Bring back “Continue anyway”",
    highRiskOn: () => "Turn off high-risk hours",
    highRiskFrom: (v) => `High-risk hours start at ${hourLabel(v)}`,
    highRiskTo: (v) => `High-risk hours end at ${hourLabel(v)}`,
  };
  function hourLabel(h) {
    h = Number(h) % 24;
    return h === 0 ? "midnight" : h === 12 ? "noon" : h < 12 ? h + " am" : h - 12 + " pm";
  }
  function changeLabel(p) {
    if (p.kind === "unwatch") return homeUi.showWatch ? `Remove “${p.key}”` : "Remove a watch-list entry";
    if (p.kind === "unwatchapp") return `Stop watching ${p.label || p.key}`;
    if (p.kind === "quit") return "Quit Pause on this Mac";
    const f = SETTING_LABELS[p.key];
    return f ? f(p.value) : "Change a setting";
  }
  /** Hold a loosening change and tell the person when it'll be ready. */
  async function hold(change) {
    const p = C.requestChange(state, change);
    await persist();
    homeUi.notice = `Held until ${new Date(p.readyAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}. Come back then and tap Apply. You can cancel any time.`;
    renderHome();
    const el = document.getElementById("pending");
    if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function sessionKind(s) {
    if (isPractice(s.trigger)) return "Practice";
    if (isApp(s.trigger)) return "Watched app";
    if (C.isSearchHit(s.trigger)) return "Search";
    return "Watched site";
  }

  /* -------------------------------- theme --------------------------------- */

  const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");
  function applyTheme() {
    const pref = state.settings.appearance || "auto";
    const dark = pref === "dark" || (pref === "auto" && darkQuery.matches);
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", dark ? "#2c2468" : "#b3a6ff");
  }
  try { darkQuery.addEventListener("change", applyTheme); } catch (e) { /* old webviews */ }

  /* --------------------------------- state -------------------------------- */

  let state = C.defaults();
  let view = "home"; // home | pause | done | exited
  let ui = {}; // per-view transient UI state
  let homeUi = { showWatch: false, section: "home" };
  let env = { incognito: null };
  let tick = null;

  async function persist() { await Platform.save(state); }

  async function boot() {
    const loaded = await Platform.load();
    state = C.normalize(loaded);
    applyTheme();
    if (Platform.incognito) { try { env.incognito = await Platform.incognito(); } catch (e) { /* ignore */ } }
    // A reinstall or new phone: quietly pick up an earlier Google Play purchase.
    if (Platform.restoreQuiet && !state.license.unlocked) { try { Platform.restoreQuiet(); } catch (e) { /* not from Play */ } }
    if (!loaded) await persist();
    if (params.get("mode") === "pause") {
      await beginPause(params.get("target") || "", params.get("hit") || "");
    } else if (Platform.kind !== "mac" && state.activePause && state.activePause.endsAt > Date.now()) {
      // A pause is still running — opening home doesn't skip it.
      await beginPause(state.activePause.target, state.activePause.hit);
    } else {
      const sec = params.get("section");
      if (sec) { homeUi.section = sec; homeUi.tab = tabFor(sec); if (sec === "watch") homeUi.showWatch = true; }
      if (sec === "quit") homeUi.quitCard = true;
      if (sec === "unlock") renderUnlock();
      else if (!sec && !state.flags.welcomed && !state.sessions.length) renderWelcome();
      else if (sec === "support") renderSupport();
      else if (sec === "slip") renderSlip();
      else renderHome();
      if (sec) { const t = document.getElementById(sec); if (t) t.scrollIntoView({ block: "start" }); }
    }
    if (Platform.onChange) Platform.onChange(async () => {
      if (view === "pause") return;
      state = C.normalize(await Platform.load());
      applyTheme();
      if (view === "home") renderHome();
    });
    document.addEventListener("visibilitychange", () => { if (!document.hidden && view === "home") renderHome(); });
    // Keep "Ready in…" countdowns current; redraw when something becomes ready.
    setInterval(() => {
      if (view !== "home" || !state.pending.length) return;
      const active = document.activeElement;
      if (active && active.matches && active.matches("input, textarea, select")) return;
      const now = Date.now();
      let flip = false;
      document.querySelectorAll(".js-ready").forEach((el) => {
        const at = Number(el.dataset.at);
        if (at <= now && el.textContent !== "Ready") flip = true;
        else if (at > now) el.textContent = "Ready in " + untilText(at);
      });
      if (flip) renderHome();
    }, 20000);
    let wasWide = isWide();
    window.addEventListener("resize", () => {
      const w = isWide();
      if (w === wasWide) return;
      wasWide = w;
      if (view === "home") renderHome();
      else if (view === "pause" && !ui.path) renderPause();
    });
  }

  /* ---------------------------------- home --------------------------------- */

  function protectionInfo() {
    if (Platform.kind === "android") {
      const on = Platform.protectionOn();
      const apps = state.watchApps.length;
      return on
        ? { on: true, title: "Protection is on", sub: `Watching 9 browsers${apps ? " and " + plural(apps, "app", "apps") : ""}.` }
        : { on: false, title: "Protection is off", sub: "Turn on Pause in Accessibility so it can step in. It only reads the address bar and search boxes; nothing leaves your phone. If the switch is greyed out, open Settings › Apps › Pause › ⋮ › Allow restricted settings, then try again.", action: "protect", actionLabel: "Turn on protection" };
    }
    if (Platform.kind === "mac") {
      const on = Platform.protectionOn();
      return on
        ? (Platform.firefoxStatus && Platform.firefoxStatus() === "access"
          ? { on: false, title: "Firefox needs one more step", sub: "Safari and Chromium browsers are covered. To watch Firefox, allow Pause in Accessibility settings.", action: "axaccess", actionLabel: "Open Accessibility settings" }
          : { on: true, title: "Protection is on", sub: "Safari, Chrome, Arc, Vivaldi, Edge, Brave, Opera and Firefox." })
        : { on: false, title: "A browser said no", sub: "Open Automation settings, find Pause, and switch each browser on.", action: "protect", actionLabel: "Open Automation settings" };
    }
    if (Platform.kind === "extension") {
      if (env.incognito === false) return { on: false, title: "Private windows aren't covered", sub: "Pause can't see Incognito windows until you allow it. On the extensions page, switch on “Allow in Incognito”.", action: "extpage", actionLabel: "Open extension settings" };
      return { on: true, title: "Protection is on", sub: "Watching this browser, including private windows." };
    }
    return { on: false, title: "Preview mode", sub: "This is the web preview. Install the Mac app, browser extension or Android app for real protection." };
  }

  function protectionCard(compact) {
    const p = protectionInfo();
    return `<section class="glass card ${compact ? "" : ""}" style="display:flex;gap:12px;align-items:flex-start">
      <span class="status-dot ${p.on ? "" : "off"}"></span>
      <div class="col grow"><span class="h2">${esc(p.title)}</span><span class="sub">${esc(p.sub)}</span>
      ${p.action ? `<div class="mt"><button class="btn primary sm" data-act="${p.action}">${esc(p.actionLabel)}</button></div>` : ""}</div>
    </section>`;
  }

  function statsNumbers() {
    const st = C.stats(state);
    return {
      total: st.total,
      ridden: st.ridden,
      week: st.week,
      stretch: st.currentDays ? plural(st.currentDays, "day", "days") : "Day 1",
      longest: plural(st.longestDays, "day", "days"),
      longestDays: st.longestDays,
      avgDrop: st.avgDrop,
      slips: st.slips,
    };
  }

  function dropNote(n) {
    return n.avgDrop != null && n.avgDrop > 0
      ? `<span class="chip-note ok">During a pause your urge drops about ${n.avgDrop} points on average. It passes.</span>`
      : "";
  }

  function fallNote() {
    const e = C.escalation(state);
    return e.level > 0
      ? `<span class="chip-note warm">Next pause: ${e.minutes} min (${e.multiplier}×). It resets after 30 quiet minutes.</span>`
      : "";
  }

  function watchCard() {
    const n = state.watch.length;
    const apps = Platform.listApps ? state.watchApps.length : 0;
    const summary = `${plural(n, "site & word", "sites & words")}${apps ? " · " + plural(apps, "app", "apps") : ""} · ${homeUi.showWatch ? "showing" : "hidden"}`;
    let body = "";
    if (homeUi.showWatch) {
      body = `
        <form class="row" data-form="watch">
          <input class="field grow" name="entry" placeholder="Add a site or word…" autocomplete="off" autocapitalize="off" aria-label="Add a site or word" />
          <button class="btn primary sm">Add</button>
        </form>
        <div class="chips">${state.watch.map((w, i) => `<span class="chip">${esc(w)}<button aria-label="Remove ${esc(w)}" data-act="unwatch" data-i="${i}">×</button></span>`).join("") || `<span class="small">Nothing on the list yet.</span>`}</div>
        ${Platform.listApps ? `
        <div class="h2 mt">Watched apps</div>
        <form class="row" data-form="app">
          <select class="field grow" name="pkg" aria-label="Choose an app"><option value="">Choose an app…</option>${Platform.listApps().filter((a) => !state.watchApps.some((w) => w.pkg === a.pkg)).map((a) => `<option value="${esc(a.pkg)}">${esc(a.label)}</option>`).join("")}</select>
          <button class="btn primary sm">Add</button>
        </form>
        <div class="chips">${state.watchApps.map((a, i) => `<span class="chip">${esc(a.label)}<button aria-label="Remove ${esc(a.label)}" data-act="unwatchapp" data-i="${i}">×</button></span>`).join("") || `<span class="small">No apps on the list.</span>`}</div>` : ""}`;
    }
    return `<section class="glass card" id="watch" style="display:flex;flex-direction:column;gap:12px">
      <div class="between">
        <div class="col"><span class="h2">Your watch list</span><span class="sub">Your own extras, on top of built-in protection · ${esc(summary)}</span></div>
        <button class="btn soft sm" data-act="togglewatch" aria-expanded="${homeUi.showWatch}">${ICON.eye}${homeUi.showWatch ? "Hide" : "Show"}</button>
      </div>
      ${body}
      <span class="small">${homeUi.showWatch ? "Single words match any address or search. Searches about quitting or recovery are never paused." : "Kept hidden so a glance at your screen stays private."}</span>
    </section>`;
  }

  function builtinCard() {
    const s = state.settings;
    const ssWhere = Platform.kind === "extension" ? "this browser" : Platform.kind === "mac" ? "Safari and Chromium browsers" : "";
    return `<section class="glass card" id="protection" style="display:flex;flex-direction:column;gap:12px">
      <div class="col"><span class="h2">Built-in protection</span><span class="sub">Pause already knows tens of thousands of adult sites and search terms, including slang and misspellings. The list stays hidden: you never have to read it or type it.</span></div>
      <div class="setting first">
        <div class="col"><span class="t">Built-in lists</span><span class="sub">${s.builtinProtection !== false ? "On. Searches about recovery are never paused." : "Off. Only your own watch list is used."}</span></div>
        <input class="switch" type="checkbox" role="switch" aria-label="Built-in protection" ${s.builtinProtection !== false ? "checked" : ""} data-set="builtinProtection" />
      </div>
      ${ssWhere ? `<div class="setting">
        <div class="col"><span class="t">SafeSearch lock</span><span class="sub">Keeps Google, Bing, DuckDuckGo${Platform.kind === "extension" ? " and YouTube" : ""} on their safe settings in ${ssWhere}, so image searches stay clean.</span></div>
        <input class="switch" type="checkbox" role="switch" aria-label="SafeSearch lock" ${s.safeSearch !== false ? "checked" : ""} data-set="safeSearch" />
      </div>` : ""}
      ${dnsBlock()}
    </section>`;
  }

  function dnsDone() {
    if (Platform.dnsStatus) return Platform.dnsStatus() === "family";
    return !!state.flags.dnsDone;
  }

  function dnsBlock() {
    const kind = Platform.kind;
    if (kind === "web") return "";
    const done = dnsDone();
    const head = `<div class="col"><span class="t">Second layer: family DNS</span><span class="sub">A free filter from Cloudflare that blocks adult sites for every app${kind === "extension" ? " in this browser" : ""}, even ones Pause can't see.</span></div>`;
    const caveat = `<span class="small">Family filters sometimes block a sex-education or LGBTQ+ health site by mistake. If that happens, it's the DNS filter, not Pause.</span>`;
    if (done) return `<div class="setting stack">${head}<span class="chip-note ok">Family DNS is on ✓</span>${kind !== "android" ? `<button class="linkish" style="align-self:flex-start;padding:0" data-act="dnsundo">I turned it off</button>` : ""}</div>`;
    if (kind === "android") {
      const st = Platform.dnsStatus ? Platform.dnsStatus() : "off";
      return `<div class="setting stack">${head}
        ${st === "custom" ? `<span class="chip-note warm">You're using a different Private DNS. Switch it to the family filter below for adult-site blocking.</span>` : ""}
        <ol class="steps"><li>Tap the button. It copies the address and opens network settings.</li><li>Open <b>Private DNS</b> (sometimes under “More connection settings”).</li><li>Choose <b>Private DNS provider hostname</b>, paste <span class="code">${DNS_HOST}</span>, and save.</li></ol>
        <button class="btn primary sm" style="align-self:flex-start" data-act="dnsandroid">Copy address & open settings</button>${caveat}</div>`;
    }
    if (kind === "mac") {
      return `<div class="setting stack">${head}
        <ol class="steps"><li>Tap <b>Add the DNS profile</b>.</li><li>In System Settings › Privacy & Security › <b>Profiles</b>, double-click “Pause second layer” and choose Install.</li><li>Come back and tap <b>It's installed</b>.</li></ol>
        <div class="row"><button class="btn primary sm" data-act="dnsmac">Add the DNS profile</button><button class="btn soft sm" data-act="dnsdone">It's installed</button></div>${caveat}</div>`;
    }
    return `<div class="setting stack">${head}
      <ol class="steps"><li>Open Chrome settings › Privacy and security › <b>Security</b>.</li><li>Turn on <b>Use secure DNS</b>, choose <b>Add custom DNS service provider</b>.</li><li>Paste <span class="code">https://${DNS_HOST}/dns-query</span>.</li></ol>
      <div class="row"><button class="btn primary sm" data-act="dnschrome">Open security settings</button><button class="btn soft sm" data-act="dnsdone">Done</button></div>${caveat}</div>`;
  }

  function planText(p) {
    return `If <b>${esc(p.when)}</b>, then I'll <b>${esc(p.then)}</b>.`;
  }

  function plansCard() {
    return `<section class="glass card" id="plans" style="display:flex;flex-direction:column;gap:12px">
      <div class="col"><span class="h2">Your if-then plans</span><span class="sub">Decide now, while you're calm, what you'll do when an urge shows up. Pause shows your plan on the pause screen.</span></div>
      ${state.plans.map((p, i) => `<div class="plan-row"><div class="plan">${planText(p)}</div><button class="btn ghost sm" aria-label="Remove plan" data-act="unplan" data-i="${i}">×</button></div>`).join("")}
      ${state.plans.length && !homeUi.addPlan ? `<button class="btn soft sm" style="align-self:flex-start" data-act="addplan">Add another plan</button>` : `<form data-form="plan" style="display:flex;flex-direction:column;gap:8px">
        <label class="sub" for="pw">If…</label>
        <input id="pw" class="field" name="when" list="plan-when" placeholder="I'm in bed with my phone" maxlength="120" autocomplete="off" />
        <label class="sub" for="pt">then I'll…</label>
        <input id="pt" class="field" name="then" list="plan-then" placeholder="put my phone in another room" maxlength="120" autocomplete="off" />
        <datalist id="plan-when">${PLAN_WHEN.map((x) => `<option value="${esc(x)}">`).join("")}</datalist>
        <datalist id="plan-then">${PLAN_THEN.map((x) => `<option value="${esc(x)}">`).join("")}</datalist>
        <button class="btn primary sm" style="align-self:flex-start">Add plan</button>
      </form>`}
    </section>`;
  }

  function hardMomentCard() {
    const s = state.settings;
    return `<section class="glass card" id="moment" style="display:flex;flex-direction:column;gap:10px">
      <span class="h2">Hard moment?</span>
      <div class="row" style="flex-wrap:wrap;gap:8px">
        <button class="btn soft sm" data-act="support">Get support</button>
        ${s.supportPhone ? `<button class="btn soft sm" data-act="textsomeone">Text ${esc(s.supportName || "my person")}</button>` : ""}
        <button class="btn ghost sm" data-act="slip">I slipped</button>
      </div>
      ${homeUi.slipSaved ? `<span class="chip-note ok">Saved. Go gently today. The next urge is a fresh chance.</span>` : `<span class="small">A slip doesn't erase anything here. It's information, not a verdict.</span>`}
    </section>`;
  }

  function gettingStartedCard() {
    if (state.flags.setupHidden) return "";
    const prot = protectionInfo();
    const items = [];
    if (Platform.kind !== "web") items.push(["Turn on protection", prot.on, prot.action || "none"]);
    items.push(
      ["Built-in protection is on", state.settings.builtinProtection !== false, "protection"],
      ["Write one if-then plan", state.plans.length > 0 || locked("plans"), "plans"],
      ["Pick someone you can text", !!state.settings.supportPhone, "person"],
      ["Set your high-risk hours", !!state.settings.highRiskOn, "risky"],
    );
    if (Platform.kind !== "web") items.push(["Add the second layer (family DNS)", dnsDone(), "protection"]);
    if (Platform.canNotify) items.push(["Get a nudge if protection turns off", Platform.canNotify(), "notify"]);
    if (items.every((x) => x[1])) return "";
    return `<section class="glass card" id="setup" style="display:flex;flex-direction:column;gap:4px">
      <div class="between"><span class="h2">Set up in a few minutes</span><button class="btn ghost sm" data-act="hidesetup">Hide</button></div>
      <span class="sub" style="padding-bottom:4px">Do this while you're calm. It's for the version of you who won't be.</span>
      ${items.map(([t, ok, go]) => `<div class="check-row ${ok ? "done" : ""}"><span class="dot">${ok ? "✓" : ""}</span><span class="t grow">${esc(t)}</span>${ok || go === "none" ? "" : `<button class="btn soft sm" data-act="${go === "notify" ? "asknotify" : ["protection", "plans", "person", "risky"].indexOf(go) >= 0 ? "goto" : go}" data-k="${go}">${go === "notify" ? "Allow" : "Go"}</button>`}</div>`).join("")}
    </section>`;
  }

  function quitCard() {
    if (!homeUi.quitCard || !Platform.quit) return "";
    const pending = state.pending.some((p) => p.kind === "quit");
    return `<section class="glass card" id="quit" style="display:flex;flex-direction:column;gap:10px">
      <span class="h2">Quit Pause?</span>
      <span class="sub">Quitting stops Pause from watching. Like any change that loosens protection, it waits ${fmtMins(state.settings.lockDelayMinutes)}${C.lockoutUntil(state) > Date.now() ? ", and longer right after a pause" : ""}, so the choice gets made calmly.</span>
      <div class="row">${pending ? `<span class="chip-note warm">Quit is waiting below.</span>` : `<button class="btn primary sm" data-act="requestquit">Request quit</button>`}<button class="btn ghost sm" data-act="closequit">Keep Pause running</button></div>
    </section>`;
  }

  const locked = (f) => C.isLocked(state, f);

  const UNLOCK_WHAT = {
    stats: "Your stats are still being saved. Unlock Pause to see them again.",
    plans: "Your if-then plans are saved. Unlock Pause to see and use them again.",
    paths: "Affirmation, Challenge and Funny cats come back when you unlock Pause.",
  };

  function lockedCard(feature) {
    return `<section class="glass card" style="display:flex;flex-direction:column;gap:10px">
      <span class="h2">🔓 Unlock Pause · ${C.PRICE}, once</span>
      <span class="sub">${UNLOCK_WHAT[feature] || ""} Protection, Breathe and Emergency exit stay free, always.</span>
      <button class="btn primary sm" style="align-self:flex-start" data-act="unlock">See what's included</button>
    </section>`;
  }

  function trialChip() {
    const a = C.access(state);
    // After the trial the locked stats card already says it; the chip is only for the last few days.
    if (a.paid || a.locked || a.daysLeft > 5) return "";
    return `<button class="chip-note ${a.locked ? "warm" : ""}" style="text-align:left;cursor:pointer;border:0" data-act="unlock">${a.locked ? `Your free trial has ended. Protection stays on. Unlock the rest for ${C.PRICE} →` : `Free trial: ${plural(a.daysLeft, "day", "days")} left · Unlock for ${C.PRICE} →`}</button>`;
  }

  function licenseCard() {
    const a = C.access(state);
    const L = state.license;
    const status = a.paid
      ? `Unlocked${L.source === "play" ? " through Google Play" : L.source === "key" ? " with a license key" : L.source === "appstore" ? " through the App Store" : ""}. Thank you for supporting Pause.`
      : a.trial ? `Free trial: ${plural(a.daysLeft, "day", "days")} left. Everything is open.` : "Free trial ended. Protection, Breathe and Emergency exit stay on.";
    return `<div class="setting stack" id="license">
      <div class="col"><span class="t">Pause license</span><span class="sub">${esc(status)}</span></div>
      ${a.paid ? "" : `<button class="btn primary sm" style="align-self:flex-start" data-act="unlock">Unlock for ${C.PRICE}</button>`}
    </div>`;
  }

  function purchaseBlock() {
    const k = Platform.kind;
    if (k === "android") {
      return `<button class="btn primary lg block" data-act="buyplay">Unlock for ${C.PRICE}</button>
        <button class="linkish" data-act="restore">Already bought it? Restore purchase</button>
        <p class="caption">Paid once through Google Play. No subscription.</p>`;
    }
    if (k === "extension" || k === "mac") {
      return `${BUY_URL ? `<button class="btn primary lg block" data-act="link" data-url="${esc(BUY_URL)}">Buy for ${C.PRICE}</button>` : `<span class="chip-note">Checkout opens at launch.</span>`}
        <form data-form="license" style="display:flex;flex-direction:column;gap:8px;width:100%">
          <label class="sub" for="lk">Have a license key? One key unlocks the Mac app and the browser extension.</label>
          <div class="row"><input id="lk" class="field grow" name="key" placeholder="XXXXXXXX-XXXX-XXXX-XXXX-XXXXXXXXXXXX" autocomplete="off" spellcheck="false" />
          <button class="btn soft sm">Activate</button></div>
          <span class="small js-lic-msg" role="status" aria-live="polite"></span>
        </form>`;
    }
    return `<p class="caption">Pause is ${C.PRICE} once on Android, iPhone, iPad, Mac and Chrome.</p>`;
  }

  function aboutCard() {
    let ver = "preview";
    try { if (Platform.version) ver = Platform.version(); } catch (e) { /* older native app */ }
    return `<section class="glass card" id="about" style="display:flex;flex-direction:column;gap:12px">
      <span class="h2" style="font-size:18px">About</span>
      <div class="row" style="gap:12px;align-items:center">${mark()}
        <div class="col"><span style="font-weight:700;font-size:16px">Pause</span><span class="sub">Version ${esc(ver)}</span></div></div>
      <span class="sub">Made by ${PUBLISHER}. Pause is a tool for riding out urges, not treatment.</span>
      <div class="row" style="flex-wrap:wrap;gap:8px">
        <button class="btn soft sm" data-act="link" data-url="${SITE_URL}">Website</button>
        <button class="btn soft sm" data-act="link" data-url="${SITE_URL}privacy.html">Privacy policy</button>
        <button class="btn soft sm" data-act="link" data-url="${SITE_URL}support.html">Help & support</button>
        <button class="btn ghost sm" data-act="notices" aria-expanded="${homeUi.notices ? "true" : "false"}">Open-source notices</button>
      </div>
      ${homeUi.notices ? `<div class="small" style="line-height:1.55">
        <b>Built-in site list</b> from StevenBlack/hosts (porn-only), MIT License, © Steven Black and contributors.<br>
        <b>Sora</b> typeface, © 2019 The Sora Project Authors, SIL Open Font License 1.1.<br>
        Android app uses AndroidX and Google Play Billing (Apache License 2.0).</div>` : ""}
      <span class="small">© 2026 ${PUBLISHER}</span>
    </section>`;
  }

  function renderUnlock() {
    view = "unlock";
    clearInterval(tick);
    stopActivity();
    Platform.setLocked(false);
    entered("unlock");
    const a = C.access(state);
    $app.innerHTML = `<div class="screen" style="gap:16px">
      <div class="topbar"><button class="glass icon-btn" aria-label="Back to Pause home" data-act="home">${ICON.back}</button><span class="spacer"></span></div>
      <div class="col" style="gap:6px">
        <h1 class="h1">${a.paid ? "Pause is unlocked." : a.locked ? "Your 21 days are up." : "Unlock Pause"}</h1>
        <p class="lead">${a.paid ? "Thank you. Everything is yours to keep." : `${C.PRICE}, once. No subscription, no account, nothing leaves your device.`}</p>
      </div>
      <section class="glass card" style="display:flex;flex-direction:column;gap:10px">
        <span class="h2" style="font-size:15px">Always free</span>
        <span class="sub">🛡️ Protection and built-in lists · 🌬️ Breathe · 🚨 Emergency exit · Get support · Text someone · the settings lock</span>
        <span class="h2" style="font-size:15px;padding-top:6px">Unlocked for ${C.PRICE}</span>
        <span class="sub">🎙️ Affirmation · 🧠 Challenge · 🐱 Funny cats · 🧭 If-then plans · Your stats and progress</span>
      </section>
      ${a.paid ? "" : `<section class="glass card" style="display:flex;flex-direction:column;gap:10px;align-items:center">${purchaseBlock()}</section>`}
      <p class="caption">Why a 21-day trial? Three weeks gives you time to see whether pausing helps, through good days and hard ones. Lasting change usually takes longer than that, so keep going either way.</p>
    </div>`;
  }

  function lockoutChip() {
    const lo = C.lockoutUntil(state);
    return lo > Date.now()
      ? `<span class="chip-note warm">Settings stay steady for ${untilText(lo)} after your last pause. Adding to your watch list still works.</span>`
      : "";
  }

  function pendingCard() {
    C.prunePending(state);
    const list = state.pending;
    if (!list.length && !homeUi.notice) return "";
    const lo = C.lockoutUntil(state);
    const now = Date.now();
    return `<section class="glass card" id="pending" style="display:flex;flex-direction:column;gap:10px">
      <div class="col"><span class="h2">Waiting changes</span><span class="sub">Loosening a setting waits ${fmtMins(state.settings.lockDelayMinutes) === "off" ? "until after the post-pause lock" : fmtMins(state.settings.lockDelayMinutes)}, so a decision made in the moment can't undo one made calmly.</span></div>
      ${homeUi.notice ? `<span class="chip-note ok">${esc(homeUi.notice)}</span>` : ""}
      ${list.map((p) => {
        const ready = p.readyAt <= now && lo <= now;
        const when = ready ? "Ready" : `Ready in ${untilText(Math.max(p.readyAt, lo))}`;
        return `<div class="list-row" style="padding-top:8px;flex-wrap:wrap">
          <div class="col grow"><span style="font-weight:600">${esc(changeLabel(p))}</span><span class="sub js-ready" data-at="${Math.max(p.readyAt, lo)}">${when}</span></div>
          <div class="row" style="gap:8px">
            ${ready ? `<button class="btn primary sm" data-act="applypending" data-id="${p.id}">Apply</button>` : ""}
            <button class="btn ghost sm" data-act="cancelpending" data-id="${p.id}">Cancel</button>
          </div>
        </div>`;
      }).join("")}
    </section>`;
  }

  function recentCard() {
    const recent = state.sessions.slice().reverse().slice(0, 6);
    return `<section class="glass card" id="recent" style="display:flex;flex-direction:column">
      <span class="h2" style="padding-bottom:6px">Recent pauses</span>
      ${recent.length ? recent.map((r) => `<div class="list-row"><span>${esc(sessionKind(r))} <span class="sub">· ${esc(ago(r.at))}</span></span>${r.completed ? `<span class="tag ok">rode it out</span>` : r.endedAt ? `<span class="tag no">stepped out</span>` : `<span class="tag no">in progress</span>`}</div>`).join("") : `<span class="sub">No pauses yet. When one happens, it shows up here.</span>`}
    </section>`;
  }

  function settingsCard() {
    const s = state.settings;
    const ap = s.appearance || "auto";
    const fill = ((C.clamp(s.pauseMinutes, 1, 15) - 1) / 14) * 100;
    return `<section class="glass card" id="settings" style="display:flex;flex-direction:column;gap:14px;padding:20px">
      <span class="h2" style="font-size:18px">Settings</span>
      ${licenseCard()}
      <div class="setting first stack">
        <div class="between"><label class="t" for="pm">Pause length</label><span class="t num" style="color:var(--link);font-weight:700"><span id="pmv">${s.pauseMinutes}</span> min</span></div>
        <input id="pm" class="slider" type="range" min="1" max="15" step="1" value="${s.pauseMinutes}" data-set="pauseMinutes" style="--fill:${fill}%" />
      </div>
      <div class="setting">
        <div class="col"><span class="t">Fall timer</span><span class="sub">Back within 30 min doubles the next pause (max 60)</span></div>
        <input class="switch" type="checkbox" role="switch" aria-label="Fall timer" ${s.escalationEnabled ? "checked" : ""} data-set="escalationEnabled" />
      </div>
      ${Platform.openPinning ? `<div class="setting">
        <div class="col"><span class="t">Strict lock</span><span class="sub">Pins the pause so Back, Home and Recents do nothing until it ends. Turn on App pinning in your phone's security settings first. <button class="linkish" style="padding:0" data-act="pinning">Open security settings</button></span></div>
        <input class="switch" type="checkbox" role="switch" aria-label="Strict lock" ${s.strictLock ? "checked" : ""} data-set="strictLock" />
      </div>` : ""}
      <div class="setting stack">
        <div class="col"><span class="t">Settings lock</span><span class="sub">Making Pause stricter always works right away. Loosening it waits, and stays locked for a while after a real pause.</span></div>
        ${lockoutChip()}
        <div class="between"><label class="sub" for="ld" style="font-size:14px;color:var(--text)">Wait before loosening</label>
          <select id="ld" class="field field-sm" data-set="lockDelayMinutes">${[5, 15, 30, 60, 120, 240, 1440].map((m) => `<option value="${m}" ${Number(s.lockDelayMinutes) === m ? "selected" : ""}>${fmtMins(m)}</option>`).join("")}</select></div>
        <div class="between"><label class="sub" for="lp" style="font-size:14px;color:var(--text)">Lock after a pause</label>
          <select id="lp" class="field field-sm" data-set="afterPauseLockMinutes">${[0, 30, 60, 120, 240, 1440].map((m) => `<option value="${m}" ${Number(s.afterPauseLockMinutes) === m ? "selected" : ""}>${m ? fmtMins(m) : "Off"}</option>`).join("")}</select></div>
      </div>
      <div class="setting">
        <div class="col"><span class="t">Allow “Continue anyway”</span><span class="sub">After a full pause, lets a site through for 10 minutes. Turning this off works right away; turning it back on waits.</span></div>
        <input class="switch" type="checkbox" role="switch" aria-label="Allow continue anyway" ${s.allowContinue !== false ? "checked" : ""} data-set="allowContinue" />
      </div>
      <div class="setting stack" id="risky">
        <div class="between"><div class="col"><span class="t">High-risk hours</span><span class="sub">Pauses are twice as long during the hours urges usually hit.</span></div>
          <input class="switch" type="checkbox" role="switch" aria-label="High-risk hours" ${s.highRiskOn ? "checked" : ""} data-set="highRiskOn" /></div>
        ${s.highRiskOn ? `<div class="between"><label class="sub" for="hf" style="font-size:14px;color:var(--text)">From</label>
          <select id="hf" class="field field-sm" data-set="highRiskFrom">${Array.from({ length: 24 }, (_, h) => `<option value="${h}" ${Number(s.highRiskFrom) === h ? "selected" : ""}>${hourLabel(h)}</option>`).join("")}</select></div>
        <div class="between"><label class="sub" for="ht" style="font-size:14px;color:var(--text)">Until</label>
          <select id="ht" class="field field-sm" data-set="highRiskTo">${Array.from({ length: 24 }, (_, h) => `<option value="${h}" ${Number(s.highRiskTo) === h ? "selected" : ""}>${hourLabel(h)}</option>`).join("")}</select></div>
        ${C.inHighRisk(state) ? `<span class="chip-note warm">You're in your high-risk hours now.</span>` : ""}` : ""}
      </div>
      <div class="setting stack" id="person">
        <div class="col"><span class="t">Someone you can text</span><span class="sub">Adds a “Text” button to the pause screen with a short, discreet message. Stays on this device.</span></div>
        <div class="row"><input class="field grow" placeholder="Name" maxlength="40" value="${esc(s.supportName)}" data-set="supportName" aria-label="Their name" />
        <input class="field grow" placeholder="Phone number" inputmode="tel" maxlength="24" value="${esc(s.supportPhone)}" data-set="supportPhone" aria-label="Their phone number" /></div>
      </div>
      <div class="setting">
        <div class="col"><span class="t">Appearance</span><span class="sub">Auto follows your system</span></div>
        <div class="seg" role="radiogroup" aria-label="Appearance">
          ${["auto", "light", "dark"].map((k) => `<button role="radio" aria-checked="${ap === k}" data-act="appearance" data-v="${k}">${k[0].toUpperCase() + k.slice(1)}</button>`).join("")}
        </div>
      </div>
      <div class="setting stack">
        <label class="t" for="ca">Your own affirmation</label>
        <textarea id="ca" class="field" maxlength="300" placeholder="Something you'd want to hear in the moment…" data-set="customAffirmation">${esc(s.customAffirmation)}</textarea>
      </div>
      <div class="setting stack">
        <label class="t" for="eu">Emergency exit goes to</label>
        <input id="eu" class="field" value="${esc(s.emergencyExitUrl)}" data-set="emergencyExitUrl" inputmode="url" autocapitalize="off" />
        <div class="row">
          <button class="btn ghost sm" data-act="exitpreset" data-url="https://www.google.com">Google</button>
          <button class="btn ghost sm" data-act="exitpreset" data-url="https://en.wikipedia.org/wiki/Special:Random">Random Wikipedia</button>
        </div>
      </div>
    </section>`;
  }

  function exitBlock() {
    return `<div class="foot" style="padding-top:12px">
      <button class="btn exit lg block" data-act="emergency-home"><span aria-hidden="true">🚨</span>Emergency exit</button>
      <p class="caption">Takes you straight to your safe page.</p>
    </div>`;
  }

  function greeting() {
    const h = new Date().getHours();
    return h < 5 ? "Up late" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
  }

  function renderHome() {
    if (view !== "home") homeUi.notice = "";
    view = "home";
    clearInterval(tick);
    stopActivity();
    Platform.setLocked(false);
    applyTheme();
    const n = statsNumbers();
    entered("home");
    if (isWide()) {
      const nav = [["home", "Home"], ["protection", "Protection"], ["watch", "Watch list"], ["plans", "Plans"], ["settings", "Settings"], ["recent", "Recent pauses"]];
      const p = protectionInfo();
      $app.innerHTML = `<div class="desk">
        <nav class="glass desk-nav" aria-label="Pause">
          <div class="row" style="padding:0 8px 14px;gap:10px">${mark("md")}<span style="font-size:22px;font-weight:700;letter-spacing:-0.6px">Pause</span></div>
          ${nav.map(([k, t]) => `<a href="#${k}" class="${homeUi.section === k ? "on" : ""}" data-act="nav" data-k="${k}">${t}</a>`).join("")}
          <div class="tile" style="margin-top:18px;display:flex;gap:10px;align-items:flex-start;padding:12px">
            <span class="status-dot ${p.on ? "" : "off"}" style="width:10px;height:10px;box-shadow:none"></span>
            <span style="font-size:13px;line-height:1.4">${esc(p.title)}<br><span class="sub">${esc(p.sub)}</span>${p.action ? `<br><button class="btn primary sm mt" data-act="${p.action}">${esc(p.actionLabel)}</button>` : ""}</span>
          </div>
        </nav>
        <div class="desk-main" id="home" role="region" aria-label="Pause home">
          <div class="between" style="align-items:flex-end;flex-wrap:wrap">
            <div><h1 style="margin:0;font-size:34px;font-weight:700;letter-spacing:-1.2px">${greeting()}</h1><p style="margin:4px 0 0;font-size:15px" class="sub">Ride out the urge. It always passes.</p></div>
            <button class="btn primary" data-act="practice">Practice a pause</button>
          </div>
          ${gettingStartedCard()}
          ${trialChip()}
          ${locked("stats") ? lockedCard("stats") : `<div class="stat-row">
            <div class="glass card"><div class="n">${n.ridden}</div><div class="sub" style="font-size:14px">urges ridden out</div></div>
            <div class="glass card"><div class="n">${n.week}</div><div class="sub" style="font-size:14px">this week</div></div>
            <div class="glass card"><div class="n">${n.stretch}</div><div class="sub" style="font-size:14px">current stretch${n.longestDays ? " · longest " + n.longest : ""}</div></div>
          </div>
          ${dropNote(n) || fallNote() ? `<div class="row" style="flex-wrap:wrap">${dropNote(n)}${fallNote()}</div>` : ""}`}
          ${quitCard()}
          ${pendingCard()}
          ${hardMomentCard()}
          <div class="desk-cols">
            <div style="display:flex;flex-direction:column;gap:16px">${settingsCard()}${aboutCard()}</div>
            <div style="display:flex;flex-direction:column;gap:16px">${builtinCard()}${watchCard()}${locked("plans") ? lockedCard("plans") : plansCard()}${recentCard()}</div>
          </div>
          ${exitBlock()}
        </div>
      </div>`;
      return;
    }
    const tab = homeUi.tab || "home";
    const tabs = [["home", "🏠", "Home"], ["protect", "🛡️", "Protection"], ["plans", "🧭", "Plans"], ["settings", "⚙️", "Settings"]];
    const head = tab === "home"
      ? `<h1 class="sr-only">Pause home</h1><header class="brand">${mark()}<div class="col"><span class="brand-name">Pause</span><span class="sub" style="font-size:14px">Ride out the urge. It always passes.</span></div></header>`
      : tab === "settings" ? `<h1 class="sr-only">Settings</h1>` : `<h1 class="h1 tab-title">${tabs.find((t) => t[0] === tab)[2]}</h1>`;
    let body = "";
    if (tab === "home") {
      body = `${protectionCard()}
      ${gettingStartedCard()}
      ${trialChip()}
      ${locked("stats") ? `${lockedCard("stats")}<button class="btn primary block" data-act="practice">Practice a pause</button>` : `<section class="glass card" style="display:flex;flex-direction:column;gap:14px;padding:18px">
        <div class="row" style="align-items:baseline"><span class="big-num">${n.ridden}</span><span style="font-size:15px;font-weight:600">urges ridden out</span></div>
        <div class="grid2">
          <div class="tile"><div class="n">${n.week}</div><div class="small">this week</div></div>
          <div class="tile"><div class="n">${n.stretch}</div><div class="small">current stretch${n.longestDays ? " · longest " + n.longest : ""}</div></div>
        </div>
        ${dropNote(n)}
        ${fallNote()}
        <button class="btn primary block" data-act="practice">Practice a pause</button>
      </section>`}
      ${hardMomentCard()}
      ${quitCard()}
      ${recentCard()}
      ${exitBlock()}`;
    } else if (tab === "protect") {
      body = `${builtinCard()}${watchCard()}`;
    } else if (tab === "plans") {
      body = locked("plans") ? lockedCard("plans") : `${plansCard()}`;
    } else {
      body = `${settingsCard()}${aboutCard()}`;
    }
    $app.innerHTML = `<div class="screen has-tabs">
      ${head}
      ${pendingCard()}
      ${body}
    </div>
    <nav class="tabbar glass" aria-label="Pause sections">
      ${tabs.map(([k, ic, t]) => `<button class="tab ${tab === k ? "on" : ""}" data-act="tab" data-k="${k}" ${tab === k ? 'aria-current="page"' : ""}><span aria-hidden="true">${ic}</span>${t}</button>`).join("")}
    </nav>`;
  }

  // Which phone tab holds a given card.
  function tabFor(k) {
    if (k === "protection" || k === "watch") return "protect";
    if (k === "plans") return "plans";
    if (k === "settings" || k === "person" || k === "risky") return "settings";
    return "home";
  }

  /** Go to a card by id: switches phone tab if needed, then scrolls to it. */
  function showSection(k, focusId) {
    homeUi.section = k;
    if (k === "watch") homeUi.showWatch = true;
    homeUi.tab = tabFor(k);
    renderHome();
    const t = document.getElementById(focusId || (k === "settings" ? "settings" : k));
    if (t) t.scrollIntoView({ behavior: "smooth", block: "start" });
    else window.scrollTo(0, 0);
  }

  async function setSetting(key, value) {
    if (key === "pauseMinutes") value = C.clamp(value, 1, 15);
    if (key === "emergencyExitUrl") value = String(value).trim();
    state.settings[key] = value;
    await persist();
  }

  /* --------------------------------- pause --------------------------------- */

  async function beginPause(target, hit) {
    view = "pause";
    ui = { path: null, done: new Set(), finished: false };
    C.startPause(state, target, hit);
    await persist();
    Platform.setLocked(true);
    renderPause();
    clearInterval(tick);
    tick = setInterval(updateClock, 1000);
  }

  function remaining() {
    const ap = state.activePause;
    if (!ap) return 0;
    return Math.max(0, Math.ceil((ap.endsAt - Date.now()) / 1000));
  }

  function timerSvg(size) {
    const r = size === "lg" ? 82 : 68;
    const box = size === "lg" ? 180 : 150;
    const sw = size === "lg" ? 7 : 6;
    const c = 2 * Math.PI * r;
    const ap = state.activePause;
    const left = remaining();
    const off = ap ? c * (left / (ap.minutes * 60)) : 0;
    return `<div class="glass timer ${size || ""}">
      <svg width="${box}" height="${box}" viewBox="0 0 ${box} ${box}" aria-hidden="true">
        <circle cx="${box / 2}" cy="${box / 2}" r="${r}" fill="none" stroke="var(--ring-track)" stroke-width="${sw}"/>
        <circle class="js-ring" data-c="${c}" cx="${box / 2}" cy="${box / 2}" r="${r}" fill="none" stroke="#7c6ff0" stroke-width="${sw}" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${off}" transform="rotate(-90 ${box / 2} ${box / 2})" style="transition:stroke-dashoffset 1s linear"/>
      </svg>
      <div class="in"><span class="clock js-clock" role="timer" aria-live="off">${clock(left)}</span><span class="lbl js-lbl">${left ? "REMAINING" : "YOU DID IT"}</span></div>
    </div>`;
  }

  function lockOrGo() {
    const left = remaining();
    return left
      ? `<div class="glass lockbar js-lock"><span aria-hidden="true">🔒</span><span>Locked until the pause ends · <span class="js-left num">${clock(left)}</span></span></div>`
      : `<button class="btn primary block js-lock" data-act="letmego">The urge passed — let me go ✓</button>`;
  }

  function updateClock() {
    const ap = state.activePause;
    if (!ap || view !== "pause") return;
    const left = remaining();
    const total = ap.minutes * 60;
    document.querySelectorAll(".js-ring").forEach((el) => el.setAttribute("stroke-dashoffset", String(Number(el.dataset.c) * (left / total))));
    document.querySelectorAll(".js-clock").forEach((el) => (el.textContent = clock(left)));
    document.querySelectorAll(".js-lbl").forEach((el) => (el.textContent = left ? "REMAINING" : "YOU DID IT"));
    document.querySelectorAll(".js-left").forEach((el) => (el.textContent = clock(left)));
    document.querySelectorAll(".js-left-pill").forEach((el) => (el.textContent = left ? clock(left) + " left" : "Time's up"));
    if (!left && !ui.unlocked) {
      ui.unlocked = true;
      Platform.setLocked(false);
      if (!ui.path) renderPause();
      else document.querySelectorAll(".js-lock").forEach((el) => { el.outerHTML = lockOrGo(); });
    }
  }

  function wayTiles(wide) {
    return `<div class="ways">${PATH_KEYS.map((p, i) => {
      const lk = locked(p);
      return `
      <button class="glass way ${lk ? "is-locked" : ""}" data-act="path" data-p="${p}" ${lk ? `aria-describedby="lock-note"` : ""}>
        <span class="em" aria-hidden="true">${lk ? "🔒" : PATHS[p].emoji}</span>
        <span class="t">${PATHS[p].label}</span><span class="s">${lk ? "Unlocks with Pause" : PATHS[p].blurb}</span>
        ${ui.done.has(p) ? `<span class="done">Done ✓</span>` : wide && !lk ? `<span class="k">Press ${i + 1}</span>` : ""}
      </button>`;
    }).join("")}</div>
    ${PATH_KEYS.some((p) => locked(p)) ? `<p class="caption js-locknote" id="lock-note">Breathe is always free. ${UNLOCK_WHAT.paths}</p>` : ""}`;
  }

  function escalationChip(ap) {
    return ap.multiplier > 1 ? `<span class="chip-note warm selfc">This pause is ${ap.multiplier}× longer: you came back within 30 minutes.</span>` : "";
  }

  function currentSession() {
    const id = state.activePause ? state.activePause.id : state.lastPauseId;
    return state.sessions.find((x) => x.id === id) || null;
  }

  function scale(which) {
    return `<div class="scale" role="group" aria-label="Urge strength from 1 to 10">${Array.from({ length: 10 }, (_, k) => `<button data-act="rate" data-w="${which}" data-v="${k + 1}">${k + 1}</button>`).join("")}</div>
      <div class="scale-ends"><span>a little</span><span>overwhelming</span></div>`;
  }

  function urgeBlock() {
    const s = currentSession();
    if (s && s.urgeBefore) return `<span class="chip-note ok js-urge selfc">Urge noted: ${s.urgeBefore}/10. Notice how it changes.</span>`;
    return `<div class="glass card js-urge" style="display:flex;flex-direction:column;gap:8px;padding:14px 16px;width:100%;box-sizing:border-box">
      <span style="font-weight:600;font-size:15px">How strong is the urge right now?</span>${scale("before")}</div>`;
  }

  function afterBlock() {
    const s = currentSession();
    if (!s) return "";
    if (s.urgeAfter) {
      const drop = s.urgeBefore ? s.urgeBefore - s.urgeAfter : null;
      return `<div class="glass card js-after" style="display:flex;flex-direction:column;align-items:center;gap:4px;padding:14px 18px">
        ${s.urgeBefore ? `<span class="drop">${s.urgeBefore} → ${s.urgeAfter}</span>` : `<span class="drop">${s.urgeAfter}/10</span>`}
        <span class="sub" style="text-align:center">${drop > 0 ? "The urge came down. It always does, if you give it time." : drop === 0 ? "Still there, and you still didn't act on it. That's the skill." : "It's okay if it's still strong. You rode it out anyway."}</span></div>`;
    }
    return `<div class="glass card js-after" style="display:flex;flex-direction:column;gap:8px;padding:14px 16px;width:100%;box-sizing:border-box">
      <span style="font-weight:600;font-size:15px">How strong is it now?</span>${scale("after")}</div>`;
  }

  function planBlock(ap) {
    if (!state.plans.length || locked("plans")) return "";
    const p = state.plans[Math.abs(Number(ap && ap.id) || 0) % state.plans.length];
    return `<div class="plan" style="width:100%;box-sizing:border-box"><span class="eyebrow" style="display:block;margin-bottom:4px">Your plan</span>${planText(p)}</div>`;
  }

  function textButton(block) {
    const s = state.settings;
    if (!s.supportPhone) return "";
    return `<button class="btn soft ${block ? "block" : ""}" data-act="textsomeone"><span aria-hidden="true">💬</span>Text ${esc(s.supportName || "my person")}</button>`;
  }

  function riskyChip(ap) {
    return ap && ap.risky ? `<span class="chip-note warm selfc">High-risk hours: this pause is twice as long.</span>` : "";
  }

  function textSomeone(btn) {
    const s = state.settings;
    const phone = String(s.supportPhone || "").replace(/[^0-9+]/g, "");
    if (!phone) return;
    // The Mac pause covers the whole screen, so Messages would open behind it: point to the phone instead.
    if (Platform.kind === "mac" && view === "pause" && btn) {
      btn.textContent = `Text ${s.supportName || "them"} from your phone: ${s.supportPhone}`;
      return;
    }
    const msg = "Hey, having a rough moment. Could you call or text me when you can?";
    if (Platform.sendText) return Platform.sendText(phone, msg);
    location.href = "sms:" + phone + "?&body=" + encodeURIComponent(msg);
  }

  function renderPause() {
    if (ui.path) return renderActivity();
    const ap = state.activePause;
    entered("pause");
    if (isWide()) {
      $app.innerHTML = `<div class="dgate">
        <div class="between" style="flex-wrap:wrap">
          <div class="row">${mark("sm")}<span class="eyebrow" style="color:var(--dim);font-size:13px">Pause caught it</span></div>
          <span class="glass pill" style="font-size:13px;font-weight:600;color:var(--dim)">${esc(contextLabel(ap))}</span>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:48px;align-items:center">
          <div style="flex:1 1 380px;min-width:0;display:flex;flex-direction:column;align-items:flex-start;gap:20px">
            <h1>Hold on. Let's give this a minute.</h1>
            <p style="margin:0;font-size:17px;line-height:1.55;max-width:440px" class="sub">Nothing here is judging you. Pick something to do while the urge burns itself out.</p>
            ${escalationChip(ap)}${riskyChip(ap)}
            ${urgeBlock()}
            ${planBlock(ap)}
            <div style="display:flex;align-items:center;gap:24px;flex-wrap:wrap">
              ${timerSvg("lg")}
              <div class="col" style="gap:6px"><span style="font-size:14px;font-weight:600;color:var(--link)" class="js-lockline">${remaining() ? "Locked until the pause ends" : "You made it through"}</span><span class="sub">${plural(C.stats(state).ridden, "urge", "urges")} ridden out so far</span></div>
            </div>
          </div>
          <div style="flex:1 1 480px;min-width:0;display:flex;flex-direction:column;gap:12px">${wayTiles(true)}${textButton(false)}</div>
        </div>
        <div class="foot">
          ${remaining() ? "" : lockOrGo()}
          <button class="btn exit lg" data-act="emergency"><span aria-hidden="true">🚨</span>Emergency exit<span class="kbd">Esc</span></button>
          <p class="caption">Opens your safe page. Back within 30 min? Next pause doubles.</p>
        </div>
      </div>`;
      return;
    }
    $app.innerHTML = `<div class="screen" style="gap:16px">
      <div style="display:flex;flex-direction:column;align-items:center;gap:8px;text-align:center">
        <span class="eyebrow">Pause caught it</span>
        <h1 class="h1">Hold on. Let's give this a minute.</h1>
        <p class="lead">Nothing here is judging you. Pick something while the urge burns out.</p>
      </div>
      ${escalationChip(ap)}${riskyChip(ap)}
      ${urgeBlock()}
      ${timerSvg()}
      ${planBlock(ap)}
      ${wayTiles(false)}
      ${textButton(true)}
      ${lockOrGo()}
      <div class="foot">
        <button class="btn exit block" style="height:52px;border-radius:26px;font-size:17px" data-act="emergency"><span aria-hidden="true">🚨</span>Emergency exit</button>
        <p class="caption">Opens your safe page. Back within 30 min? Next pause doubles.</p>
      </div>
    </div>`;
  }

  function openPath(p) {
    // Never send someone to a store mid-urge: a locked option just points back to Breathe.
    if (locked(p)) {
      const n = document.querySelector(".js-locknote");
      if (n) { n.textContent = "That one unlocks with Pause. Breathe is right here and always free."; n.classList.add("chip-note"); }
      return;
    }
    stopActivity();
    ui.path = p;
    renderActivity();
    window.scrollTo(0, 0);
  }

  function backToChoices() {
    stopActivity();
    ui.path = null;
    renderPause();
  }

  function markDone(p) {
    ui.done.add(p);
    ui.lastPath = p;
    backToChoices();
  }

  let activityCleanup = null;
  function stopActivity() {
    if (activityCleanup) { try { activityCleanup(); } catch (e) { /* ignore */ } activityCleanup = null; }
  }

  function topbar() {
    const left = remaining();
    return `<div class="topbar">
      <button class="glass icon-btn" aria-label="Back to choices" data-act="allpaths">${ICON.back}</button>
      <span class="glass pill js-left-pill">${left ? clock(left) + " left" : "Time's up"}</span>
      <span class="spacer"></span>
    </div>`;
  }

  function renderActivity() {
    const p = ui.path;
    entered("activity:" + p);
    $app.innerHTML = `<div class="screen" id="activity" style="gap:18px"></div>`;
    const el = document.getElementById("activity");
    ({ breathe: Breathe, affirmation: Affirmation, challenge: Challenge, cats: Cats })[p](el);
  }

  async function letMeGo() {
    if (remaining() > 0) return;
    const ap = state.activePause;
    if (!ap) return;
    const path = ui.path || ui.lastPath || [...ui.done][0] || "none";
    C.finishPause(state, path, true);
    await persist();
    stopActivity();
    clearInterval(tick);
    Platform.setLocked(false);
    renderDone(ap);
  }

  function renderDone(ap) {
    view = "done";
    entered("done");
    const practice = isPractice(ap.hit);
    const host = targetName(ap);
    const st = C.stats(state);
    ui.feel = new Set();
    ui.doneAp = ap;
    const canContinue = !practice && state.settings.allowContinue !== false && ap.target !== undefined && (ap.target || isApp(ap.hit));
    $app.innerHTML = `<div class="screen center" style="position:relative;overflow:hidden">${confetti()}
      <span class="big-em" aria-hidden="true">🌅</span>
      <h1 class="end-title">You rode it out.</h1>
      <p class="end-body">That's ${plural(st.ridden, "urge", "urges")} ridden out. This one didn't get to decide for you.</p>
      ${afterBlock()}
      <div class="end-actions">
        <button class="btn primary lg block" data-act="safe">Take me somewhere better →</button>
        <button class="btn ghost lg block" data-act="home">${practice ? "Back to Pause home" : "Open Pause home"}</button>
      </div>
      ${canContinue ? `<div class="js-reflect" style="display:flex;flex-direction:column;align-items:center;gap:6px">
        <button class="linkish" data-act="reflect">Continue anyway</button>
        <p class="caption">Back in a pause within 30 minutes? The next one doubles.</p></div>` : ""}
    </div>`;
  }

  function reflectBlock(ap) {
    const host = targetName(ap);
    return `<div class="glass card js-reflect" style="display:flex;flex-direction:column;gap:10px;padding:16px;width:100%;box-sizing:border-box;text-align:left">
      <span style="font-weight:600;font-size:15px">Before you go: what are you really after right now?</span>
      <div class="feel">${FEELINGS.map((f) => `<button data-act="feel" data-v="${esc(f)}" aria-pressed="false">${esc(f)}</button>`).join("")}</div>
      <span class="small">Naming it takes the edge off. Is there another way to get that?</span>
      <button class="btn soft sm js-go" style="align-self:flex-start" data-act="continue" data-target="${esc(ap.target)}" data-hit="${esc(ap.hit)}" disabled>Continue to ${esc(host)} for 10 minutes</button>
      ${textButton(false)}
    </div>`;
  }

  /* ------------------------------- slip & support ------------------------------ */

  function renderSlip() {
    view = "slip";
    clearInterval(tick);
    stopActivity();
    Platform.setLocked(false);
    ui = { feel: new Set() };
    entered("slip");
    const n = statsNumbers();
    $app.innerHTML = `<div class="screen" style="gap:16px">
      <div class="topbar"><button class="glass icon-btn" aria-label="Back to Pause home" data-act="home">${ICON.back}</button><span class="spacer"></span></div>
      <div style="display:flex;flex-direction:column;align-items:center;gap:8px;text-align:center">
        <span class="big-em" aria-hidden="true">🌱</span>
        <h1 class="h1">A slip is information, not a verdict.</h1>
        <p class="lead">Everything you've built still counts: ${plural(n.ridden, "urge", "urges")} ridden out${n.longestDays ? `, and your longest stretch of ${n.longest} stays on the record` : ""}. Let's learn from this one.</p>
      </div>
      <section class="glass card" style="display:flex;flex-direction:column;gap:10px">
        <span class="h2">What was going on just before?</span>
        <div class="feel">${FEELINGS.map((f) => `<button data-act="feel" data-v="${esc(f)}" aria-pressed="false">${esc(f)}</button>`).join("")}</div>
        <textarea class="field js-note" maxlength="280" placeholder="Anything else you noticed? Time, place, what led up to it. Stays on this device."></textarea>
      </section>
      <section class="glass card" style="display:flex;flex-direction:column;gap:10px">
        <span class="h2">One small next step</span>
        <div class="row" style="flex-wrap:wrap;gap:8px">
          <button class="btn soft sm" data-act="slipgoto" data-k="plans">Write an if-then plan</button>
          <button class="btn soft sm" data-act="slipgoto" data-k="risky">Set high-risk hours</button>
          <button class="btn soft sm" data-act="support">Get support</button>
        </div>
      </section>
      <div class="end-actions">
        <button class="btn primary lg block" data-act="saveslip">Save and go home</button>
        <button class="btn ghost lg block" data-act="home">Go home without saving</button>
      </div>
      <p class="caption">Be as kind to yourself as you'd be to a friend. Shame makes the next urge louder; curiosity makes it quieter.</p>
    </div>`;
  }

  function renderDisclosure() {
    view = "disclosure";
    entered("disclosure");
    $app.innerHTML = `<div class="screen" style="gap:16px">
      <div class="topbar"><button class="glass icon-btn" aria-label="Back to Pause home" data-act="home">${ICON.back}</button><span class="spacer"></span></div>
      <h1 class="h1">How Pause uses Accessibility</h1>
      <section class="glass card" style="display:flex;flex-direction:column;gap:12px">
        <p class="sub" style="margin:0;font-size:15px;line-height:1.55">To step in when an urge pulls you toward adult content, Pause uses Android's Accessibility service. With your permission it:</p>
        <ul class="steps" style="padding-left:18px">
          <li><b>Reads the web address</b> in your browser's address bar, and the text you type into <b>search boxes</b>, to check it against your watch list and Pause's built-in list.</li>
          <li><b>Notices which app is open</b>, so it can pause apps you chose to watch.</li>
          <li><b>Shows a full-screen pause</b> over other apps while a pause is running.</li>
        </ul>
        <p class="sub" style="margin:0;font-size:15px;line-height:1.55"><b>Everything stays on your phone.</b> Pause doesn't collect, store or send what you browse or type. Nothing is shared with anyone. It ignores messages, passwords and everything else on screen.</p>
        <p class="small" style="margin:0">You can switch this off any time in Settings › Accessibility › Pause. Details are in the <a href="#" data-act="link" data-url="https://maciastevin.github.io/Pause_Urge_Gate/privacy.html">privacy policy</a>.</p>
      </section>
      <div class="end-actions">
        <button class="btn primary lg block" data-act="a11yagree">I agree, open Accessibility settings</button>
        <button class="btn ghost lg block" data-act="home">Not now</button>
      </div>
    </div>`;
  }

  function renderWelcome() {
    view = "welcome";
    entered("welcome");
    $app.innerHTML = `<div class="screen" style="gap:18px;justify-content:center;min-height:100vh;box-sizing:border-box;max-width:560px;margin:0 auto">
      <header class="brand">${mark()}<div class="col"><span class="brand-name">Pause</span><span class="sub" style="font-size:14px">Ride out the urge. It always passes.</span></div></header>
      <h1 class="h1" style="text-align:left">When an urge hits, Pause gives you a few minutes and a calm way through.</h1>
      <section class="glass card" style="display:flex;flex-direction:column;gap:14px">
        <div class="row" style="align-items:flex-start;gap:12px"><span style="font-size:24px" aria-hidden="true">🛡️</span><div class="col"><span class="t" style="font-weight:700">Protection is built in</span><span class="sub">Pause already knows tens of thousands of adult sites and searches. You never have to type them.</span></div></div>
        <div class="row" style="align-items:flex-start;gap:12px"><span style="font-size:24px" aria-hidden="true">⏳</span><div class="col"><span class="t" style="font-weight:700">A pause, not a wall</span><span class="sub">Breathe, say an affirmation, do a quick challenge or watch funny cats while the urge peaks and fades.</span></div></div>
        <div class="row" style="align-items:flex-start;gap:12px"><span style="font-size:24px" aria-hidden="true">🔒</span><div class="col"><span class="t" style="font-weight:700">Private</span><span class="sub">No account. Everything stays on this device.</span></div></div>
      </section>
      <button class="btn primary lg block" data-act="welcomed">Set it up (about 3 minutes)</button>
      <p class="caption">Pause is a tool for riding out urges, not treatment. It works best alongside support from people you trust.</p>
    </div>`;
  }

  function renderSupport() {
    view = "support";
    clearInterval(tick);
    stopActivity();
    Platform.setLocked(false);
    entered("support");
    $app.innerHTML = `<div class="screen" style="gap:16px">
      <div class="topbar"><button class="glass icon-btn" aria-label="Back to Pause home" data-act="home">${ICON.back}</button><span class="spacer"></span></div>
      <div class="col" style="gap:6px"><h1 class="h1">You don't have to do this alone.</h1>
        <p class="lead">Talking to someone is one of the strongest things you can do. These are free and confidential.</p></div>
      <section class="glass card" style="display:flex;flex-direction:column">
        ${SUPPORT.map((x) => `<div class="help-row"><span class="h2" style="font-size:15px">${esc(x.title)}</span><a href="${esc(x.href)}" data-act="link" data-url="${esc(x.href)}">${esc(x.line)}</a><span class="sub">${esc(x.note)}</span></div>`).join("")}
      </section>
      ${state.settings.supportPhone ? textButton(true) : ""}
      <p class="caption">Pause is a tool to help you ride out urges. It isn't treatment, and it works best alongside a counselor or a group. Outside the US, your doctor or a local helpline can point you to support near you. If you're in danger, call 911 or your local emergency number.</p>
    </div>`;
  }

  async function emergencyExit() {
    const url = C.safeUrl(state.settings.emergencyExitUrl);
    if (state.activePause) {
      C.finishPause(state, ui.path || ui.lastPath || "none", false);
      await persist();
    }
    stopActivity();
    clearInterval(tick);
    Platform.setLocked(false);
    Platform.emergency(url);
    renderExited(url);
  }

  function renderExited(url) {
    view = "exited";
    entered("exited");
    $app.innerHTML = `<div class="screen center" style="padding-left:24px;padding-right:24px">
      <span class="big-em" aria-hidden="true">🌿</span>
      <h1 class="end-title">You're out.</h1>
      <p class="end-body">Your safe page should have opened. Go there, breathe, let the moment pass. If it didn't open, tap below.</p>
      <div class="end-actions">
        <button class="btn primary lg block" data-act="safe" data-url="${esc(url)}">Open my safe page →</button>
        <button class="btn ghost lg block" data-act="home">Back to Pause home</button>
      </div>
      <span class="caption" style="margin-top:8px;font-size:13px">Still counts: you caught it. 💜</span>
    </div>`;
  }

  /* ------------------------------- activities ------------------------------ */

  function Breathe(el) {
    // 4-2-4 rhythm, six breaths. The orb's CSS animation runs on the same 10 s cycle.
    const phases = [["Breathe in", "In 4", 4], ["Hold", "Hold 2", 2], ["Let it go", "Out 4", 4]];
    const GOAL = 6;
    let i = 0, breaths = 0, t = null;
    function updateProgress() {
      const fin = breaths >= GOAL;
      el.querySelectorAll(".dots i").forEach((d, k) => d.classList.toggle("on", k < breaths));
      const count = el.querySelector(".js-count");
      if (count) count.textContent = `${Math.min(breaths, GOAL)} of ${GOAL} breaths`;
      if (fin && !el.querySelector('[data-p="breathe"]')) {
        const msg = el.querySelector(".js-msg");
        if (msg) msg.textContent = "Six slow breaths. Notice your shoulders?";
        const card = el.querySelector(".js-card");
        if (card) card.insertAdjacentHTML("beforeend", `<button class="btn mintsoft" data-act="pathdone" data-p="breathe">That helped ✓</button>`);
      }
    }
    function draw() {
      const fin = breaths >= GOAL;
      el.innerHTML = `${topbar()}<h1 class="sr-only">Breathe</h1>
        <div class="orb-stage"><div class="glass orb-ring"><div class="orb"><span class="js-phase" aria-live="polite">${phases[i][0]}</span></div></div></div>
        <div class="phases">${phases.map((p, k) => `<span class="${k === i ? "on" : "glass"}">${p[1]}</span>`).join("")}</div>
        <div class="glass card js-card" style="display:flex;flex-direction:column;gap:10px;align-items:center">
          <p style="margin:0;text-align:center;font-size:15px;line-height:1.5" class="sub js-msg">${fin ? "Six slow breaths. Notice your shoulders?" : "Follow the orb. Each breath takes the edge off a little more."}</p>
          <div class="dots">${Array.from({ length: GOAL }, (_, k) => `<i class="${k < breaths ? "on" : ""}"></i>`).join("")}<span class="sub js-count" style="margin-left:4px">${Math.min(breaths, GOAL)} of ${GOAL} breaths</span></div>
          ${fin ? `<button class="btn mintsoft" data-act="pathdone" data-p="breathe">That helped ✓</button>` : ""}
        </div>`;
    }
    function step() {
      t = setTimeout(() => {
        if (i === phases.length - 1) breaths++;
        i = (i + 1) % phases.length;
        const label = el.querySelector(".js-phase");
        const pills = el.querySelectorAll(".phases span");
        if (label) label.textContent = phases[i][0];
        pills.forEach((s, k) => { s.className = k === i ? "on" : "glass"; });
        if (i === 0) updateProgress();
        step();
      }, phases[i][2] * 1000);
    }
    draw();
    step();
    activityCleanup = () => clearTimeout(t);
  }

  function Affirmation(el) {
    const custom = state.settings.customAffirmation.trim();
    const list = custom ? [custom].concat(AFFIRMATIONS) : AFFIRMATIONS;
    const GOAL = 3;
    const a = { idx: custom ? 0 : Math.floor(Math.random() * list.length), said: 0, listening: false, stopping: false, heard: new Set(), typing: false, typed: "", aloud: false };
    let rec = null;
    const current = () => list[a.idx % list.length];
    const words = () => current().split(/\s+/);
    const $ = (sel) => el.querySelector(sel);

    // Built once. After this, taps only touch the pieces that change, so nothing flashes.
    el.innerHTML = `${topbar()}
      <div class="col" style="gap:4px">
        <div class="between"><h1 class="h1">🎙️ Say it out loud</h1><span class="sub js-said" style="font-weight:600"></span></div>
        <p class="lead" style="color:var(--dim)">Read it slowly. Mean it a little more each time.</p>
      </div>
      <div class="glass words js-words"></div>
      <div class="js-voice" style="display:flex;flex-direction:column;gap:14px;flex:1">
        <div class="mic-stage">
          <div class="mic js-mic"><span class="ring"></span><button data-a="listen" aria-label="Start listening">${ICON.mic}</button></div>
          <div class="levels" aria-hidden="true">${"<i></i>".repeat(9)}</div>
          <span class="js-status" style="font-size:15px;font-weight:600;text-align:center" aria-live="polite"></span>
        </div>
        <div class="glass between" style="border-radius:22px;padding:14px 16px">
          <span class="sub">Can't talk right now?</span>
          <button class="btn soft sm" data-a="type">Type it instead</button>
        </div>
      </div>
      <div class="js-typing" style="display:none;flex-direction:column;gap:10px">
        <div class="glass nomic">
          <label class="check"><input type="checkbox" data-a="aloud"/> I read the words above out loud, for real</label>
          <button class="btn mintsoft block" data-a="count" disabled>Count it ✓</button>
          <span class="small" style="text-align:center">or type it word for word</span>
          <input class="field" data-a="typed" placeholder="Type the words above…" autocomplete="off" aria-label="Type the affirmation" />
          <button class="btn primary sm block" data-a="check">Check my typing</button>
          <span class="small js-tfeedback" style="color:var(--link);font-weight:600;text-align:center" aria-live="polite"></span>
        </div>
        <button class="linkish" data-a="voice" style="align-self:center">Use my voice instead</button>
      </div>
      <p class="caption" style="font-size:11px">Your voice is checked on this device. Pause doesn't upload or keep it.</p>`;

    function showWords() {
      $(".js-words").innerHTML = words().map((w, k) => `<span class="${a.heard.has(k) ? "heard" : ""}">${esc(w)}</span>`).join("");
      $(".js-said").textContent = `${Math.min(a.said + 1, GOAL)} of ${GOAL}`;
    }
    function paintHeard() {
      el.querySelectorAll(".js-words span").forEach((s, k) => s.classList.toggle("heard", a.heard.has(k)));
    }
    function setStatus(text) {
      const st = $(".js-status");
      if (st) st.textContent = text;
    }
    function showMic() {
      $(".js-mic").classList.toggle("on", a.listening);
      $('[data-a="listen"]').setAttribute("aria-label", a.listening ? "Stop listening" : "Start listening");
      if (a.listening) setStatus(`Listening… ${a.heard.size} of ${words().length} words heard`);
    }
    function showMode() {
      $(".js-voice").style.display = a.typing ? "none" : "flex";
      $(".js-typing").style.display = a.typing ? "flex" : "none";
      if (a.typing) {
        const box = $('[data-a="aloud"]'); box.checked = a.aloud;
        $('[data-a="count"]').disabled = !a.aloud;
        $('[data-a="typed"]').value = a.typed;
      }
    }
    function markHeard(transcript) {
      const said = new Set(norm(transcript));
      words().forEach((w, k) => { const n = norm(w)[0]; if (n && said.has(n)) a.heard.add(k); });
    }
    function finish() {
      stopListening(true);
      el.innerHTML = `${topbar()}
        <div class="mic-stage" style="text-align:center">
          <span class="big-em" aria-hidden="true">💜</span>
          <h1 class="h1">Three times, out loud.</h1>
          <p class="lead" style="max-width:20rem">That's not nothing. That's you, choosing.</p>
          <button class="btn mintsoft" data-act="pathdone" data-p="affirmation">Done ✓</button>
        </div>`;
    }
    function advance() {
      a.said++; a.idx++; a.heard = new Set(); a.typed = ""; a.aloud = false;
      if (a.said >= GOAL) return finish();
      showWords();
      showMode();
      setStatus("That one's in. 💪 Here's the next. Tap the mic when you're ready.");
      const tf = $(".js-tfeedback"); if (tf) tf.textContent = "That one's in. 💪";
    }
    function finalResult(transcript) {
      a.listening = false;
      markHeard(transcript);
      paintHeard();
      if (wordMatch(current(), transcript) >= 0.55) return advance();
      showMic();
      setStatus("I heard you, but not quite all the words. Tap the mic and try once more.");
    }
    /** Mic can't be used at all (blocked or missing): switch to the typed version. */
    function micUnavailable(msg) {
      a.listening = false;
      showMic();
      a.typing = true;
      showMode();
      $(".js-tfeedback").textContent = msg;
    }
    /** Listening ended without a usable result: stay on the mic, just say so. */
    function didntCatch() {
      a.listening = false;
      showMic();
      setStatus("Didn't catch that. Tap the mic and try again.");
    }

    window.__pauseSpeech = (t) => { if (!a.stopping) finalResult(String(t || "")); };
    window.__pauseSpeechPartial = (t) => { if (a.listening) { markHeard(String(t || "")); paintHeard(); showMic(); } };
    window.__pauseSpeechError = (code) => {
      if (a.stopping) { a.stopping = false; return; }
      if (code === "denied" || code === "unavailable") micUnavailable("The mic is off for Pause. No problem: the typed version counts just the same.");
      else didntCatch();
    };

    function stopListening(quiet) {
      a.stopping = true;
      a.listening = false;
      try { rec && rec.abort(); } catch (e) { /* ignore */ }
      if (Platform.stopListen) Platform.stopListen();
      if (!quiet) { showMic(); setStatus("Mic off. Tap it when you're ready."); }
      setTimeout(() => { a.stopping = false; }, 800);
    }

    function listen() {
      if (a.listening) return stopListening(false);
      a.stopping = false;
      if (Platform.nativeListen) {
        a.listening = true; showMic();
        Platform.nativeListen();
        return;
      }
      const Ctor = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!Ctor) return micUnavailable("This window can't listen for your voice. Type it instead; it counts just the same.");
      rec = new Ctor();
      rec.lang = "en-US"; rec.interimResults = true; rec.continuous = false;
      rec.onresult = (e) => {
        if (a.stopping) return;
        let text = "", final = false;
        for (let k = 0; k < e.results.length; k++) { text += e.results[k][0].transcript + " "; if (e.results[k].isFinal) final = true; }
        if (final) finalResult(text);
        else { markHeard(text); paintHeard(); showMic(); }
      };
      rec.onend = () => { if (a.listening && !a.stopping) didntCatch(); };
      rec.onerror = (e) => {
        if (a.stopping) return;
        const err = e && e.error;
        if (err === "not-allowed" || err === "service-not-allowed" || err === "audio-capture") micUnavailable("The mic is blocked for this window. Type it instead; it counts just the same.");
        else if (err !== "aborted") didntCatch();
      };
      a.listening = true; showMic();
      try { rec.start(); } catch (err) { didntCatch(); }
    }
    function checkTyped() {
      if (wordMatch(current(), a.typed) >= 0.8) advance();
      else $(".js-tfeedback").textContent = "Not quite. Type it word for word; feeling each word is the point.";
    }

    el.addEventListener("click", (e) => {
      const b = e.target.closest("[data-a]");
      if (!b) return;
      const k = b.getAttribute("data-a");
      if (k === "listen") listen();
      else if (k === "type") { stopListening(true); a.typing = true; $(".js-tfeedback").textContent = ""; showMode(); }
      else if (k === "voice") { a.typing = false; showMode(); showMic(); setStatus("Tap the mic and read it out loud"); }
      else if (k === "count" && a.aloud) advance();
      else if (k === "check") checkTyped();
    });
    el.addEventListener("change", (e) => {
      if (e.target.matches('[data-a="aloud"]')) { a.aloud = e.target.checked; $('[data-a="count"]').disabled = !a.aloud; }
    });
    el.addEventListener("input", (e) => { if (e.target.matches('[data-a="typed"]')) a.typed = e.target.value; });
    el.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.matches('[data-a="typed"]')) checkTyped(); });

    showWords();
    showMode();
    showMic();
    setStatus("Tap the mic and read it out loud");
    activityCleanup = () => {
      stopListening(true);
      window.__pauseSpeech = null; window.__pauseSpeechError = null; window.__pauseSpeechPartial = null;
    };
  }

  function makeProblem(level) {
    const r = (a, b) => Math.floor(Math.random() * (b - a + 1)) + a;
    if (level <= 1) { const a = r(12, 58), b = r(11, 47); return { text: `${a} + ${b}`, answer: a + b }; }
    if (level === 2) {
      if (Math.random() < 0.5) { const a = r(6, 12), b = r(4, 9); return { text: `${a} × ${b}`, answer: a * b }; }
      const a = r(60, 140), b = r(25, 59); return { text: `${a} − ${b}`, answer: a - b };
    }
    if (level === 3) { const a = r(7, 15), b = r(6, 12), c = r(15, 60); return { text: `${a} × ${b} + ${c}`, answer: a * b + c }; }
    if (Math.random() < 0.5) {
      const pct = [10, 20, 25, 50][r(0, 3)];
      const base = pct === 25 ? r(10, 50) * 4 : r(4, 20) * 10;
      return { text: `${pct}% of ${base}`, answer: (base * pct) / 100 };
    }
    const a = r(13, 29), b = r(3, 9), c = r(20, 80); return { text: `${a} × ${b} − ${c}`, answer: a * b - c };
  }

  function Challenge(el) {
    const GOAL = 8;
    let solved = 0, streak = 0, problem = makeProblem(1), entry = "";
    const level = () => Math.min(4, 1 + Math.floor(solved / 2));
    const eyebrow = () => ["", "WARMING UP", "GETTING HARDER", "GETTING HARDER", "LAST STRETCH"][level()];
    const $ = (sel) => el.querySelector(sel);

    // Built once; taps only update the pieces below, so the screen never flashes.
    el.innerHTML = `${topbar()}
      <div class="col" style="gap:10px">
        <div class="between" style="align-items:baseline"><h1 class="h1">🧠 Challenge</h1><span class="sub js-count" style="font-size:14px;font-weight:600"></span></div>
        <div class="steps" aria-hidden="true">${"<i></i>".repeat(GOAL)}</div>
      </div>
      <div class="glass problem-card">
        <span class="eyebrow js-eyebrow" style="letter-spacing:2px"></span>
        <div class="problem js-problem" aria-live="polite"></div>
        <div class="answer js-answer" aria-label="Your answer"></div>
        <span class="js-note small">No calculator. That's the point.</span>
      </div>
      <div class="keypad">${["1", "2", "3", "4", "5", "6", "7", "8", "9", "−", "0", "⌫"].map((t) => `<button class="glass" data-k="${t}" aria-label="${t === "⌫" ? "Delete" : t === "−" ? "Minus" : t}">${t}</button>`).join("")}</div>
      <button class="btn primary block js-check" style="height:52px;border-radius:26px" data-k="check" disabled>Check answer</button>`;

    function showEntry() {
      const a = $(".js-answer");
      a.textContent = entry || "your answer";
      a.classList.toggle("empty", !entry);
      $(".js-check").disabled = !entry || entry === "-";
    }
    function showProblem() {
      $(".js-count").textContent = `Problem ${solved + 1} of ${GOAL}`;
      $(".js-eyebrow").textContent = eyebrow();
      $(".js-problem").textContent = problem.text;
      el.querySelectorAll(".steps i").forEach((s, k) => { s.className = k < solved ? "done" : k === solved ? "cur" : ""; });
    }
    function showNote(ok, text) {
      const n = $(".js-note");
      n.className = "js-note chip-note " + (ok ? "ok" : "warm");
      n.textContent = text;
    }
    function shake() {
      const p = $(".js-problem");
      p.classList.remove("shake");
      void p.offsetWidth; // restart the animation
      p.classList.add("shake");
    }
    function finish() {
      el.innerHTML = `${topbar()}
        <div class="mic-stage" style="text-align:center;position:relative;overflow:hidden">${confetti()}
          <span class="big-em" aria-hidden="true">🏆</span>
          <h1 class="h1">Challenge cleared.</h1>
          <p class="lead" style="max-width:22rem">Eight problems, up to two-steppers. Your brain got its hit from finishing something hard instead.</p>
          <button class="btn mintsoft" data-act="pathdone" data-p="challenge">Done ✓</button>
        </div>`;
    }
    function press(k) {
      if (solved >= GOAL) return;
      if (k === "check") return check();
      if (k === "⌫") entry = entry.slice(0, -1);
      else if (k === "−") entry = entry.startsWith("-") ? entry.slice(1) : "-" + entry;
      else if (/^\d$/.test(k) && entry.replace("-", "").length < 5) entry += k;
      showEntry();
    }
    function check() {
      if (!entry || entry === "-") return;
      if (Number(entry) === problem.answer) {
        solved++; streak++;
        entry = "";
        if (solved >= GOAL) return finish();
        problem = makeProblem(level());
        showProblem();
        showNote(true, streak >= 2 ? `Last one right · ${streak} in a row` : "Last one right");
      } else {
        streak = 0;
        entry = "";
        shake();
        showNote(false, "Not quite. Slow down and work it through.");
      }
      showEntry();
    }
    el.addEventListener("click", (e) => { const b = e.target.closest("[data-k]"); if (b && !b.disabled) press(b.getAttribute("data-k")); });
    const onKey = (e) => {
      if (e.target && e.target.matches && e.target.matches("input, textarea")) return;
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === "Backspace") press("⌫");
      else if (e.key === "-") press("−");
      else if (e.key === "Enter") press("check");
      else return;
      e.preventDefault();
    };
    document.addEventListener("keydown", onKey);
    showProblem();
    showEntry();
    activityCleanup = () => document.removeEventListener("keydown", onKey);
  }

  function Cats(el) {
    let idx = 0, seen = 1;
    const left = remaining();
    el.innerHTML = `
      <div class="topbar"><button class="glass icon-btn" aria-label="Back to choices" data-act="allpaths">${ICON.back}</button><span class="glass pill js-left-pill">${left ? clock(left) + " left" : "Time's up"}</span><span class="spacer"></span></div>
      <section class="glass" style="border-radius:30px;padding:18px;display:flex;flex-direction:column;gap:14px">
        <div class="between"><h1 class="h1" style="font-size:22px">🐱 Funny cats</h1><button class="btn ghost sm" data-act="allpaths">← All options</button></div>
        <div class="cat-art">${CAT_SVG}</div>
        <p class="js-line" style="margin:0;font-size:16px;font-weight:500;line-height:1.5;text-align:center" aria-live="polite"></p>
        <div style="display:flex;flex-direction:column;align-items:center;gap:10px">
          <button class="btn pink" style="width:240px;height:52px;border-radius:26px;font-size:17px" data-c="more">Another one 😹</button>
          <button class="btn mintsoft js-smile" style="width:240px;height:48px;border-radius:24px;font-size:15px" data-act="pathdone" data-p="cats"></button>
        </div>
      </section>
      ${lockOrGo()}`;
    function update() {
      const l = CAT_LINES[idx % CAT_LINES.length];
      const ready = seen >= 3;
      el.querySelector(".js-line").textContent = l[0] + " " + l[1];
      const b = el.querySelector(".js-smile");
      b.disabled = !ready;
      b.textContent = ready ? "Okay, I'm smiling ✓" : `Smile first (${Math.min(seen, 3)}/3) 😊`;
    }
    el.addEventListener("click", (e) => { if (e.target.closest('[data-c="more"]')) { idx++; seen++; update(); } });
    update();
    activityCleanup = null;
  }

  /* -------------------------------- events -------------------------------- */

  document.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-act]");
    if (!b || b.disabled) return;
    const act = b.getAttribute("data-act");
    switch (act) {
      case "practice": return Platform.practice ? Platform.practice() : beginPause("", "Practice run");
      case "path": return openPath(b.getAttribute("data-p"));
      case "allpaths": return backToChoices();
      case "pathdone": return markDone(b.getAttribute("data-p"));
      case "letmego": return letMeGo();
      case "emergency": return emergencyExit();
      case "emergency-home": return emergencyExit();
      case "safe": return Platform.openSafe(b.getAttribute("data-url") || C.safeUrl(state.settings.emergencyExitUrl));
      case "home": return Platform.openHome && params.get("mode") === "pause" ? Platform.openHome() : renderHome();
      case "continue": {
        const hit = b.getAttribute("data-hit");
        const sess = currentSession();
        if (sess && ui.feel && ui.feel.size) sess.feelings = [...ui.feel];
        C.grantPass(state, hit);
        await persist();
        if (isApp(hit) && Platform.openApp) return Platform.openApp(hit.slice(4));
        return Platform.continueTo(b.getAttribute("data-target"));
      }
      case "protect":
        // Google Play requires a clear disclosure and an explicit yes before the Accessibility step.
        if (Platform.kind === "android" && !state.flags.a11yConsent) return renderDisclosure();
        return Platform.openProtection();
      case "a11yagree":
        state.flags.a11yConsent = Date.now();
        await persist();
        renderHome();
        return Platform.openProtection();
      case "rate": {
        const which = b.getAttribute("data-w");
        C.rateUrge(state, which, Number(b.getAttribute("data-v")));
        await persist();
        const box = document.querySelector(which === "after" ? ".js-after" : ".js-urge");
        if (box) box.outerHTML = which === "after" ? afterBlock() : urgeBlock();
        return;
      }
      case "reflect": {
        const box = document.querySelector(".js-reflect");
        if (box && ui.doneAp) box.outerHTML = reflectBlock(ui.doneAp);
        return;
      }
      case "feel": {
        const v = b.getAttribute("data-v");
        if (!ui.feel) ui.feel = new Set();
        if (ui.feel.has(v)) ui.feel.delete(v); else ui.feel.add(v);
        b.setAttribute("aria-pressed", String(ui.feel.has(v)));
        const go = document.querySelector(".js-go");
        if (go) go.disabled = ui.feel.size === 0;
        return;
      }
      case "support": return renderSupport();
      case "unlock": return renderUnlock();
      case "notices": {
        homeUi.notices = !homeUi.notices;
        renderHome();
        const t = document.getElementById("about");
        if (t) t.scrollIntoView({ block: "start" });
        return;
      }
      case "buyplay": return Platform.purchase ? Platform.purchase() : Platform.emergency(PLAY_URL);
      case "restore": return Platform.restorePurchases && Platform.restorePurchases();
      case "welcomed": {
        state.flags.welcomed = true;
        await persist();
        renderHome();
        const t = document.getElementById("setup");
        if (t) t.scrollIntoView({ block: "start" });
        return;
      }
      case "link": {
        e.preventDefault();
        return Platform.emergency(b.getAttribute("data-url"));
      }
      case "slip": return renderSlip();
      case "saveslip": {
        const note = document.querySelector(".js-note");
        C.logSlip(state, [...(ui.feel || [])], note ? note.value : "");
        await persist();
        homeUi.notice = "";
        homeUi.slipSaved = true;
        renderHome();
        return;
      }
      case "slipgoto": return showSection(b.getAttribute("data-k"));
      case "tab": {
        homeUi.tab = b.getAttribute("data-k");
        renderHome();
        window.scrollTo(0, 0);
        return;
      }
      case "textsomeone": return textSomeone(b);
      case "addplan": {
        homeUi.addPlan = true;
        renderHome();
        const w = document.getElementById("pw");
        if (w) w.focus();
        return;
      }
      case "unplan": {
        state.plans.splice(Number(b.getAttribute("data-i")), 1);
        await persist();
        return renderHome();
      }
      case "hidesetup": state.flags.setupHidden = true; await persist(); return renderHome();
      case "goto": return showSection(b.getAttribute("data-k"));
      case "asknotify": return Platform.askNotify && Platform.askNotify();
      case "axaccess": return Platform.openAccessibility && Platform.openAccessibility();
      case "extpage": return Platform.openExtensions && Platform.openExtensions();
      case "dnsandroid": return Platform.openDns && Platform.openDns(DNS_HOST);
      case "dnsmac": return Platform.installDnsProfile && Platform.installDnsProfile();
      case "dnschrome": {
        try { chrome.tabs.create({ url: "chrome://settings/security" }); } catch (err) { /* not in an extension */ }
        return;
      }
      case "dnsdone": state.flags.dnsDone = true; await persist(); return renderHome();
      case "dnsundo": state.flags.dnsDone = false; await persist(); return renderHome();
      case "requestquit": return hold({ kind: "quit", key: "quit", label: "Quit Pause" });
      case "closequit": homeUi.quitCard = false; return renderHome();
      case "pinning": return Platform.openPinning && Platform.openPinning();
      case "togglewatch": homeUi.showWatch = !homeUi.showWatch; return renderHome();
      case "nav": {
        e.preventDefault();
        homeUi.section = b.getAttribute("data-k");
        if (homeUi.section === "watch") homeUi.showWatch = true;
        renderHome();
        const target = document.getElementById(homeUi.section);
        if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
      case "appearance": {
        await setSetting("appearance", b.getAttribute("data-v"));
        applyTheme();
        return renderHome();
      }
      case "unwatch": {
        const i = Number(b.getAttribute("data-i"));
        const w = state.watch[i];
        if (w == null) return;
        const key = C.cleanEntry(w);
        if (C.isFresh(state, "watch", key) && C.lockoutUntil(state) <= Date.now()) {
          state.watch.splice(i, 1);
          delete state.added["watch:" + key];
          await persist();
          return renderHome();
        }
        return hold({ kind: "unwatch", key: key });
      }
      case "unwatchapp": {
        const i = Number(b.getAttribute("data-i"));
        const a = state.watchApps[i];
        if (!a) return;
        if (C.isFresh(state, "app", a.pkg) && C.lockoutUntil(state) <= Date.now()) {
          state.watchApps.splice(i, 1);
          delete state.added["app:" + a.pkg];
          await persist();
          return renderHome();
        }
        return hold({ kind: "unwatchapp", key: a.pkg, label: a.label });
      }
      case "applypending": {
        const id = Number(b.getAttribute("data-id"));
        const pend = state.pending.find((x) => x.id === id);
        const ok = C.applyChange(state, id);
        if (ok && pend && pend.kind === "quit") {
          await persist();
          if (Platform.quit) return Platform.quit();
        }
        homeUi.notice = ok ? "" : "Not ready yet.";
        await persist();
        return renderHome();
      }
      case "cancelpending": {
        C.cancelChange(state, Number(b.getAttribute("data-id")));
        homeUi.notice = "";
        await persist();
        return renderHome();
      }
      case "exitpreset": {
        await setSetting("emergencyExitUrl", b.getAttribute("data-url"));
        return renderHome();
      }
    }
  });

  document.addEventListener("submit", async (e) => {
    const fa = e.target.closest('[data-form="app"]');
    if (fa) {
      e.preventDefault();
      const pkg = fa.pkg.value;
      const app = Platform.listApps ? Platform.listApps().find((a) => a.pkg === pkg) : null;
      if (app && !state.watchApps.some((w) => w.pkg === pkg)) {
        state.watchApps.push({ pkg: app.pkg, label: app.label });
        C.markAdded(state, "app", app.pkg);
        await persist();
      }
      return renderHome();
    }
    const fl = e.target.closest('[data-form="license"]');
    if (fl) {
      e.preventDefault();
      const key = fl.key.value.trim();
      const msg = fl.querySelector(".js-lic-msg");
      if (!key || !Platform.activateLicense) return;
      msg.textContent = "Checking your key…";
      const r = await Platform.activateLicense(key);
      if (r && r.ok && LS_PRODUCT_ID && r.productId && Number(r.productId) !== LS_PRODUCT_ID) {
        msg.textContent = "That key is for a different product.";
        return;
      }
      if (r && r.ok) {
        C.unlock(state, "key", key, r.instance);
        await persist();
        return renderUnlock();
      }
      msg.textContent = (r && r.error) || "That key didn't work.";
      return;
    }
    const fp = e.target.closest('[data-form="plan"]');
    if (fp) {
      e.preventDefault();
      const when = fp.when.value.trim().replace(/^if\s+/i, "").replace(/,$/, "");
      const then = fp.then.value.trim().replace(/^(then\s+)?(i'll|i will)\s+/i, "");
      if (when && then) {
        homeUi.addPlan = false;
        state.plans.push({ when: when, then: then, at: Date.now() });
        await persist();
      }
      renderHome();
      const t = document.getElementById("plans");
      if (t) t.scrollIntoView({ block: "start" });
      return;
    }
    const f = e.target.closest('[data-form="watch"]');
    if (!f) return;
    e.preventDefault();
    const entry = C.cleanEntry(f.entry.value);
    if (entry && state.watch.map(C.cleanEntry).indexOf(entry) < 0) {
      state.watch.unshift(entry);
      C.markAdded(state, "watch", entry);
      await persist();
    }
    renderHome();
    const input = document.querySelector('[data-form="watch"] input');
    if (input) input.focus();
  });

  document.addEventListener("input", (e) => {
    const k = e.target.getAttribute && e.target.getAttribute("data-set");
    if (k === "pauseMinutes") {
      const v = document.getElementById("pmv");
      if (v) v.textContent = e.target.value;
      e.target.style.setProperty("--fill", ((e.target.value - 1) / 14) * 100 + "%");
    }
  });
  document.addEventListener("change", async (e) => {
    const k = e.target.getAttribute && e.target.getAttribute("data-set");
    if (!k) return;
    let v = e.target.type === "checkbox" ? e.target.checked : e.target.value;
    if (k === "pauseMinutes" || k === "lockDelayMinutes" || k === "afterPauseLockMinutes" || k === "highRiskFrom" || k === "highRiskTo") v = Number(v);
    if (k === "supportPhone") v = String(v).trim();
    if (C.isLoosening(state, k, v)) {
      // Snap the control back; the change waits in "Waiting changes".
      return hold({ kind: "setting", key: k, value: v });
    }
    // A stricter or neutral change cancels any held loosening of the same setting.
    if (state.pending.some((p) => p.kind === "setting" && p.key === k)) state.pending = state.pending.filter((p) => !(p.kind === "setting" && p.key === k));
    await setSetting(k, v);
    if (["pauseMinutes", "escalationEnabled", "lockDelayMinutes", "afterPauseLockMinutes", "builtinProtection", "safeSearch", "allowContinue", "highRiskOn", "highRiskFrom", "highRiskTo", "supportPhone"].indexOf(k) >= 0) renderHome();
  });

  // Desktop shortcuts on the pause screen: 1–4 pick a way through, Esc is the emergency exit.
  document.addEventListener("keydown", (e) => {
    if (view !== "pause" || ui.path) return;
    if (e.target && e.target.matches && e.target.matches("input, textarea, select")) return;
    const n = Number(e.key);
    if (n >= 1 && n <= 4) { e.preventDefault(); openPath(PATH_KEYS[n - 1]); }
    else if (e.key === "Escape" && isWide()) { e.preventDefault(); emergencyExit(); }
  });

  // Android back button / system calls
  window.PauseApp = {
    isLocked: () => view === "pause" && remaining() > 0,
    trigger: (target, hit) => beginPause(target, hit),
    refresh: () => { if (view === "home") renderHome(); },
    // Called by the Android app when Google Play confirms (or restores) the purchase.
    licensed: async (source) => {
      if (!state) return;
      C.unlock(state, source || "play", "", "");
      await persist();
      if (view === "home") renderHome();
      else if (view === "unlock") renderUnlock();
    },
    // Called by the Mac app with the Lemon Squeezy answer for a license key.
    licenseResult: (r) => { if (window.__pauseLicense) { window.__pauseLicense(r); window.__pauseLicense = null; } },
    purchaseMessage: (text) => { const m = document.querySelector(".caption"); if (view === "unlock" && m) m.textContent = text; },
  };

  boot();
})();
