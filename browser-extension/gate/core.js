/*
 * Pause core logic — shared by the gate page, the browser extension's
 * background worker, and (ported 1:1) the Android watcher service.
 * No DOM access in here.
 */
(function (g) {
  "use strict";

  // A pause that starts within this window of the previous pause counts as a
  // quick return and doubles the next timer ("fall timer").
  const QUICK_RETURN_MS = 30 * 60 * 1000;
  const MAX_PAUSE_MINUTES = 60;
  // After riding out a pause, "continue anyway" lets that site through for a bit.
  const PASS_MS = 10 * 60 * 1000;
  const MAX_SESSIONS = 500;

  const DEFAULT_WATCH = [
    "pornhub.com", "xvideos.com", "xnxx.com", "xhamster.com", "redtube.com",
    "youporn.com", "spankbang.com", "onlyfans.com", "chaturbate.com",
    "porn", "xxx", "nsfw", "hentai",
  ];

  // Android only: apps that trigger a pause when opened.
  const DEFAULT_WATCH_APPS = [
    { pkg: "com.twitter.android", label: "X" },
    { pkg: "com.reddit.frontpage", label: "Reddit" },
    { pkg: "com.tumblr", label: "Tumblr" },
  ];

  function defaults() {
    return {
      v: 1,
      settings: {
        pauseMinutes: 5,
        customAffirmation: "",
        escalationEnabled: true,
        emergencyExitUrl: "https://www.google.com",
        strictLock: false,
        appearance: "auto",
        lockDelayMinutes: 30,
        afterPauseLockMinutes: 60,
        builtinProtection: true,
        safeSearch: true,
        allowContinue: true,
        highRiskOn: false,
        highRiskFrom: 22,
        highRiskTo: 5,
        supportName: "",
        supportPhone: "",
      },
      watch: DEFAULT_WATCH.slice(),
      watchApps: DEFAULT_WATCH_APPS.map((a) => Object.assign({}, a)),
      sessions: [],
      passes: {},
      activePause: null,
      pending: [],
      added: {},
      plans: [],
      slips: [],
      flags: {},
      createdAt: Date.now(),
      license: cleanLicense(null),
    };
  }

  function normalize(s) {
    const d = defaults();
    if (!s || typeof s !== "object") return d;
    return {
      v: 1,
      settings: Object.assign({}, d.settings, s.settings || {}),
      watch: Array.isArray(s.watch) ? s.watch.filter(Boolean).map(String) : d.watch,
      watchApps: Array.isArray(s.watchApps) ? s.watchApps.filter((a) => a && a.pkg) : d.watchApps,
      sessions: Array.isArray(s.sessions) ? s.sessions : [],
      passes: s.passes && typeof s.passes === "object" ? s.passes : {},
      activePause: s.activePause && typeof s.activePause === "object" ? s.activePause : null,
      pending: Array.isArray(s.pending) ? s.pending : [],
      added: s.added && typeof s.added === "object" ? s.added : {},
      plans: Array.isArray(s.plans) ? s.plans.filter((p) => p && (p.when || p.then)) : [],
      slips: Array.isArray(s.slips) ? s.slips : [],
      flags: s.flags && typeof s.flags === "object" ? s.flags : {},
      createdAt: Number(s.createdAt) || firstSeen(s) || Date.now(),
      lastPauseId: s.lastPauseId || null,
      // The trial starts the first time this version runs, even for people who used an earlier build.
      license: cleanLicense(s.license),
    };
  }

  /* ------------------------------ trial & unlock ------------------------------ */
  const TRIAL_DAYS = 21;
  const PRICE = "$5";

  function cleanLicense(l) {
    l = l && typeof l === "object" ? l : {};
    return {
      trialStart: Number(l.trialStart) || Date.now(),
      unlocked: !!l.unlocked,
      source: String(l.source || ""),
      key: String(l.key || ""),
      instance: String(l.instance || ""),
      checkedAt: Number(l.checkedAt) || 0,
    };
  }

  /** Where this person stands: paid, in the 21-day trial, or past it. */
  function access(state, now) {
    now = now || Date.now();
    const L = state.license;
    if (L.unlocked) return { paid: true, trial: false, locked: false, daysLeft: 0 };
    const end = L.trialStart + TRIAL_DAYS * 24 * 60 * 60 * 1000;
    const daysLeft = Math.max(0, Math.ceil((end - now) / (24 * 60 * 60 * 1000)));
    return { paid: false, trial: daysLeft > 0, locked: daysLeft <= 0, daysLeft: daysLeft, endsAt: end };
  }

  // After the trial, protection, Breathe, Emergency Exit, support, slips and the settings lock stay free.
  const PREMIUM = ["affirmation", "challenge", "cats", "plans", "stats"];
  function isLocked(state, feature, now) {
    return PREMIUM.indexOf(feature) >= 0 && access(state, now).locked;
  }

  function unlock(state, source, key, instance) {
    state.license.unlocked = true;
    state.license.source = String(source || "");
    state.license.key = String(key || "");
    state.license.instance = String(instance || "");
    state.license.checkedAt = Date.now();
  }

  function firstSeen(s) {
    let t = 0;
    for (const x of (s && s.sessions) || []) if (x.at && (!t || x.at < t)) t = x.at;
    return t;
  }

  function cleanEntry(x) {
    return String(x || "")
      .trim()
      .toLowerCase()
      .replace(/^[a-z]+:\/\//, "")
      .replace(/^www\./, "")
      .replace(/\/+$/, "");
  }

  function parseUrl(url) {
    let u = String(url || "").trim().toLowerCase().replace(/^[a-z][a-z0-9+.-]*:\/\//, "");
    const cut = u.search(/[/?#]/);
    const host = (cut < 0 ? u : u.slice(0, cut)).replace(/^www\./, "").replace(/:\d+$/, "");
    const rest = cut < 0 ? "" : u.slice(cut);
    const q = rest.search(/[?#]/);
    const path = q < 0 ? rest : rest.slice(0, q);
    return { host: host, path: path, hostPath: host + path };
  }

  /**
   * Returns the watch-list entry that matches the URL, or null.
   *  - "site.com"        → that host and its subdomains
   *  - "site.com/r/x"    → URLs starting with that host + path
   *  - "keyword"         → keyword anywhere in host or path (not the query
   *                         string, so searching "how to quit porn" isn't blocked)
   */
  function match(url, watch) {
    const p = parseUrl(url);
    if (!p.host) return null;
    for (const raw of watch || []) {
      const e = cleanEntry(raw);
      if (!e) continue;
      if (e.indexOf("/") >= 0) {
        if (p.hostPath.indexOf(e) === 0 || p.hostPath.indexOf("." + e) >= 0) return e;
      } else if (e.indexOf(".") >= 0) {
        if (p.host === e || p.host.endsWith("." + e)) return e;
      } else if (stripSizes(p.hostPath).indexOf(e) >= 0) {
        return e;
      }
    }
    return null;
  }

  // Clothing sizes ("xxxl") shouldn't trip the "xxx" keyword.
  function stripSizes(t) { return String(t).replace(/x{2,}[ls]\b/gi, " "); }

  // Query-string keys that hold what someone typed into a search box.
  const SEARCH_PARAMS = ["q", "query", "search_query", "search", "p", "text", "k", "wd", "term", "keywords", "kw"];
  // Searches about getting help are never blocked.
  const RECOVERY_WORDS = [
    "quit", "quitting", "stop", "stopping", "addiction", "addicted", "addict", "recovery", "recover",
    "overcome", "nofap", "sober", "sobriety", "therapy", "therapist", "blocker", "support", "relapse",
  ];

  function isRecovery(text) {
    const words = String(text || "").toLowerCase().split(/[^a-z0-9]+/);
    return words.some((w) => RECOVERY_WORDS.indexOf(w) >= 0);
  }

  /** The search terms in a URL's query string, or "" if none. */
  function searchTerms(url) {
    const s = String(url || "");
    const qi = s.indexOf("?");
    if (qi < 0) return "";
    const out = [];
    s.slice(qi + 1).split("#")[0].split("&").forEach((pair) => {
      const eq = pair.indexOf("=");
      if (eq < 0) return;
      const key = pair.slice(0, eq).toLowerCase();
      if (SEARCH_PARAMS.indexOf(key) < 0) return;
      let v = pair.slice(eq + 1).replace(/\+/g, " ");
      try { v = decodeURIComponent(v); } catch (e) { /* keep raw */ }
      if (v.trim()) out.push(v);
    });
    return out.join(" ");
  }

  /**
   * Matches free text (a search, a typed query) against the watch list:
   * keywords anywhere, and site names without their ending ("pornhub" for
   * pornhub.com). Searches about recovery are let through.
   */
  function matchText(text, watch) {
    const t = String(text || "").toLowerCase();
    if (!t.trim() || isRecovery(t)) return null;
    const squashed = t.replace(/[^a-z0-9]+/g, "");
    for (const raw of watch || []) {
      const e = cleanEntry(raw);
      if (!e) continue;
      if (e.indexOf("/") < 0 && e.indexOf(".") < 0) {
        if (stripSizes(t).indexOf(e) >= 0) return e;
      } else {
        const name = e.split("/")[0].split(".")[0];
        if (name.length >= 4 && squashed.indexOf(name) >= 0) return e;
      }
    }
    return null;
  }

  /** match() for the address, then for any search terms in it. */
  function matchAll(url, watch) {
    return match(url, watch) || matchText(searchTerms(url), watch);
  }

  /* --------------------------- built-in protection ---------------------------
   * A hidden list of adult sites and search terms that ships with Pause, so
   * nobody has to write out what tempts them. Never shown in the app.
   * Loaded once per platform with loadBuiltin(sitesText, termsText).
   */
  let BUILTIN = null;

  const LEET = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", "$": "s", "!": "i" };

  function loadBuiltin(sitesText, termsText) {
    const sites = new Set();
    String(sitesText || "").split(/\r?\n/).forEach((l) => {
      l = l.trim().toLowerCase();
      if (l && l[0] !== "#") sites.add(l);
    });
    const roots = [], words = new Set(), phrases = [];
    String(termsText || "").split(/\r?\n/).forEach((l) => {
      l = l.trim().toLowerCase();
      if (!l || l[0] === "#") return;
      if (l[0] === "*") roots.push(normWord(l.slice(1)));
      else if (l.indexOf(" ") > 0) phrases.push(l.split(/\s+/).map(normWord));
      else words.add(normWord(l));
    });
    BUILTIN = { sites: sites, roots: roots, words: words, phrases: phrases };
    return BUILTIN;
  }

  function builtinLoaded() { return !!BUILTIN; }
  function builtinCounts() { return BUILTIN ? { sites: BUILTIN.sites.size, terms: BUILTIN.roots.length + BUILTIN.words.size + BUILTIN.phrases.length } : { sites: 0, terms: 0 }; }

  function normWord(w) {
    let out = "";
    for (const ch of String(w).toLowerCase()) out += LEET[ch] || ch;
    return out.replace(/[^a-z0-9]+/g, "");
  }

  /** Lower-cased, de-leeted words; runs of single letters ("p o r n") are joined. */
  function tokens(text) {
    let t = String(text || "").toLowerCase();
    try { t = t.normalize("NFD").replace(/[\u0300-\u036f]/g, ""); } catch (e) { /* old engine */ }
    let leet = "";
    for (const ch of t) leet += LEET[ch] || ch;
    const raw = leet.split(/[^a-z0-9]+/).filter(Boolean);
    const out = [];
    let run = "";
    for (const w of raw) {
      if (w.length === 1) { run += w; continue; }
      if (run.length >= 3) out.push(run);
      else if (run) out.push(run);
      run = "";
      out.push(w);
    }
    if (run) out.push(run);
    return out.filter((w) => !/^x{2,}[ls]$/.test(w));
  }

  // Everyday phrases that contain a listed word.
  const SAFE_PHRASES = [["blue", "tit"], ["blue", "tits"], ["great", "tit"], ["great", "tits"], ["coal", "tit"], ["pussy", "willow"], ["pussy", "cat"], ["pussy", "cats"], ["pussycat", "dolls"]];
  // Words that name the topic itself. In a search that is also about recovery
  // ("how to quit porn") they're fine; anything more explicit still pauses.
  const TOPIC_WORDS = ["porn", "porno", "pornography", "sex", "sexual", "masturbation", "masturbating", "masturbate", "fap", "fapping", "nofap", "pmo", "nsfw", "xxx", "lust"];

  function dropSafe(toks) {
    const out = toks.slice();
    for (const ph of SAFE_PHRASES) {
      for (let i = 0; i + ph.length <= out.length; i++) {
        if (ph.every((w, j) => out[i + j] === w)) out.splice(i, ph.length, "_");
      }
    }
    return out;
  }

  /** termHit, but a search about recovery only pauses if it has something beyond the topic words. */
  function searchHit(toks) {
    toks = dropSafe(toks);
    if (toks.some((w) => RECOVERY_WORDS.indexOf(w) >= 0)) {
      toks = toks.filter((w) => RECOVERY_WORDS.indexOf(w) < 0 && TOPIC_WORDS.indexOf(w) < 0);
    }
    return termHit(toks);
  }

  function shortHash(t) {
    let h = 0;
    for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  }

  function termHit(toks) {
    if (!BUILTIN || !toks.length) return false;
    for (const w of toks) {
      if (BUILTIN.words.has(w)) return true;
      for (const r of BUILTIN.roots) if (w.indexOf(r) >= 0) return true;
    }
    for (const ph of BUILTIN.phrases) {
      for (let i = 0; i + ph.length <= toks.length; i++) {
        let ok = true;
        for (let j = 0; j < ph.length; j++) if (toks[i + j] !== ph[j]) { ok = false; break; }
        if (ok) return true;
      }
    }
    return false;
  }

  /** The listed site a host belongs to, or null. */
  function builtinSite(host) {
    if (!BUILTIN || !host) return null;
    const parts = String(host).toLowerCase().replace(/^www\./, "").split(".");
    for (let i = 0; i < parts.length - 1; i++) {
      const d = parts.slice(i).join(".");
      if (BUILTIN.sites.has(d)) return d;
    }
    return null;
  }

  /** True when free text (a search) looks like a search for adult content. */
  function builtinText(text) {
    if (!BUILTIN) return false;
    return searchHit(tokens(text));
  }

  /** A pass for one search shouldn't open every search, so search hits carry a fingerprint. */
  function searchHitKey(text) {
    return "builtin:search:" + shortHash(tokens(text).join(" "));
  }

  /** Built-in check of a URL. Returns a discreet hit ("builtin:<host>") or null. */
  function builtinUrl(url) {
    if (!BUILTIN) return null;
    const p = parseUrl(url);
    if (!p.host) return null;
    const site = builtinSite(p.host);
    if (site) return "builtin:" + site;
    if (searchHit(tokens(p.host + " " + p.path))) return "builtin:" + p.host;
    const q = searchTerms(url);
    if (builtinText(q)) return searchHitKey(q);
    return null;
  }

  function isBuiltinHit(hit) { return String(hit || "").indexOf("builtin:") === 0; }
  function isSearchHit(hit) { return String(hit || "").indexOf("builtin:search") === 0; }

  /* ---------------------------- SafeSearch ---------------------------------- */
  /** The same URL with SafeSearch forced on, or null if it already is / isn't a search. */
  function safeSearchUrl(url) {
    let u;
    try { u = new URL(url); } catch (e) { return null; }
    const h = u.hostname.replace(/^www\./, "");
    const set = (k, v) => { if (u.searchParams.get(k) === v) return false; u.searchParams.set(k, v); return true; };
    let changed = false;
    if (/^google\.[a-z.]+$/.test(h) && /^\/(search|images)?$/.test(u.pathname) && u.searchParams.has("q")) changed = set("safe", "active");
    else if (h === "bing.com" && /^\/(search|images|videos)/.test(u.pathname)) changed = set("adlt", "strict");
    else if (h === "duckduckgo.com" && u.searchParams.has("q")) changed = set("kp", "1");
    else if ((h === "search.yahoo.com" || h === "images.search.yahoo.com" || h === "video.search.yahoo.com") && u.searchParams.has("p")) changed = set("vm", "r");
    else if (h === "search.brave.com" && u.searchParams.has("q")) changed = set("safesearch", "strict");
    else if (h === "yandex.com" || h === "yandex.ru") changed = set("family", "yes");
    return changed ? u.toString() : null;
  }

  /* ---------------------------- high-risk hours ----------------------------- */
  function inHighRisk(state, now) {
    const s = state.settings;
    if (!s.highRiskOn) return false;
    const h = new Date(now || Date.now()).getHours();
    const a = clamp(s.highRiskFrom, 0, 23), b = clamp(s.highRiskTo, 0, 23);
    if (a === b) return true;
    return a < b ? h >= a && h < b : h >= a || h < b;
  }

  /** Everything Pause watches: the user's list, then built-in protection. */
  function check(url, state) {
    const hit = matchAll(url, state.watch);
    if (hit) return hit;
    return state.settings.builtinProtection === false ? null : builtinUrl(url);
  }

  function checkText(text, state) {
    const hit = matchText(text, state.watch);
    if (hit) return hit;
    return state.settings.builtinProtection !== false && builtinText(text) ? searchHitKey(text) : null;
  }

  function clamp(n, lo, hi) {
    n = Number(n);
    if (!isFinite(n)) n = lo;
    return Math.max(lo, Math.min(hi, Math.round(n)));
  }

  function sessionTime(s) {
    return s.endedAt || s.at || 0;
  }

  /** Fall-timer escalation for a pause starting now. */
  function escalation(state, now) {
    now = now || Date.now();
    const risky = inHighRisk(state, now);
    const base = clamp(state.settings.pauseMinutes, 1, 15) * (risky ? 2 : 1);
    let level = 0;
    if (state.settings.escalationEnabled) {
      const ss = state.sessions.filter((s) => s.trigger !== "Practice run").sort((a, b) => sessionTime(b) - sessionTime(a));
      let prev = now;
      for (const s of ss) {
        if (prev - sessionTime(s) <= QUICK_RETURN_MS) {
          level++;
          prev = s.at || sessionTime(s);
        } else break;
      }
    }
    level = Math.min(level, 6);
    const multiplier = Math.pow(2, level);
    return { level: level, multiplier: multiplier, base: base, risky: risky, minutes: Math.min(base * multiplier, MAX_PAUSE_MINUTES) };
  }

  /** Starts (or resumes) a pause. Mutates state. Returns the active pause. */
  function startPause(state, target, hit, now) {
    now = now || Date.now();
    const ap = state.activePause;
    if (ap && ap.endsAt > now) return ap;
    if (ap && !ap.finished) {
      // Timer ran out while the gate was closed — that still counts as riding it out.
      finishPause(state, "none", true, ap.endsAt);
    }
    const esc = escalation(state, now);
    const id = now;
    state.sessions.push({ id: id, at: now, endedAt: null, path: "none", trigger: hit || "", completed: false });
    if (state.sessions.length > MAX_SESSIONS) state.sessions.splice(0, state.sessions.length - MAX_SESSIONS);
    state.activePause = {
      id: id,
      target: target || "",
      hit: hit || "",
      startedAt: now,
      endsAt: now + esc.minutes * 60 * 1000,
      minutes: esc.minutes,
      multiplier: esc.multiplier,
      risky: !!esc.risky,
    };
    return state.activePause;
  }

  function finishPause(state, path, completed, when) {
    const ap = state.activePause;
    if (!ap) return;
    const s = state.sessions.find((x) => x.id === ap.id);
    if (s) {
      s.endedAt = when || Date.now();
      s.path = path || "none";
      s.completed = !!completed;
    }
    state.lastPauseId = ap.id;
    state.activePause = null;
  }

  function grantPass(state, hit, now) {
    now = now || Date.now();
    for (const k of Object.keys(state.passes)) if (state.passes[k] < now) delete state.passes[k];
    if (hit) state.passes[hit] = now + PASS_MS;
  }

  function hasPass(state, hit, now) {
    now = now || Date.now();
    return !!(hit && state.passes && state.passes[hit] > now);
  }

  function dayKey(t) {
    const d = new Date(t);
    return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate();
  }

  const DAY_MS = 24 * 60 * 60 * 1000;

  /** Urge rating for the active pause: which: "before" | "after". */
  function rateUrge(state, which, value) {
    const ap = state.activePause;
    const id = ap ? ap.id : state.lastPauseId;
    const s = state.sessions.find((x) => x.id === id);
    if (!s) return;
    s[which === "after" ? "urgeAfter" : "urgeBefore"] = clamp(value, 1, 10);
  }

  function logSlip(state, feelings, note, now) {
    now = now || Date.now();
    state.slips.push({ at: now, feelings: (feelings || []).slice(0, 8), note: String(note || "").slice(0, 280) });
    if (state.slips.length > 365) state.slips.splice(0, state.slips.length - 365);
  }

  function stats(state, now) {
    now = now || Date.now();
    const done = state.sessions.filter((s) => s.completed);
    const real = done.filter((s) => s.trigger !== "Practice run");
    const weekAgo = now - 7 * DAY_MS;
    const week = real.filter((s) => sessionTime(s) >= weekAgo).length;
    const rated = real.filter((s) => s.urgeBefore && s.urgeAfter);
    const avgDrop = rated.length ? Math.round((rated.reduce((a, s) => a + (s.urgeBefore - s.urgeAfter), 0) / rated.length) * 10) / 10 : null;
    // Stretches between slips. A slip never erases the record.
    const start = state.createdAt || now;
    const marks = [start].concat(state.slips.map((x) => x.at).filter((t) => t >= start).sort((a, b) => a - b));
    let longest = 0;
    for (let i = 1; i < marks.length; i++) longest = Math.max(longest, marks[i] - marks[i - 1]);
    const current = now - marks[marks.length - 1];
    longest = Math.max(longest, current);
    return {
      total: state.sessions.length,
      ridden: real.length,
      week: week,
      avgDrop: avgDrop,
      ratedCount: rated.length,
      currentDays: Math.floor(current / DAY_MS),
      longestDays: Math.floor(longest / DAY_MS),
      slips: state.slips.length,
      streak: Math.floor(current / DAY_MS),
    };
  }

  function safeUrl(u) {
    u = String(u || "").trim();
    return /^https?:\/\//i.test(u) ? u : "https://www.google.com";
  }

  /* ----------------------------- settings lock -----------------------------
   * Tightening (adding to the watch list, longer pauses, switching things on)
   * applies at once. Loosening waits: the change is held for
   * settings.lockDelayMinutes, and after a real pause nothing can be loosened
   * for settings.afterPauseLockMinutes. Something added in the last 10
   * minutes (with no pause since) can be removed right away, to fix typos.
   */
  const FRESH_MS = 10 * 60 * 1000;
  const PENDING_TTL_MS = 24 * 60 * 60 * 1000;

  function lastRealPause(state) {
    let t = 0;
    for (const s of state.sessions) if (s.trigger !== "Practice run" && s.at > t) t = s.at;
    return t;
  }

  /** Until when loosening is off-limits because of a recent pause (0 = not locked). */
  function lockoutUntil(state) {
    const mins = Number(state.settings.afterPauseLockMinutes) || 0;
    const last = lastRealPause(state);
    return mins > 0 && last ? last + mins * 60000 : 0;
  }

  function isLoosening(state, key, value) {
    const s = state.settings;
    switch (key) {
      case "escalationEnabled":
      case "strictLock":
      case "builtinProtection":
      case "safeSearch":
      case "highRiskOn":
        return s[key] !== false && !!s[key] !== !!value && !value;
      case "allowContinue":
        return !s[key] && !!value;
      case "highRiskFrom":
      case "highRiskTo": {
        if (!s.highRiskOn) return false;
        const span = (a, b) => { a = clamp(a, 0, 23); b = clamp(b, 0, 23); return a === b ? 24 : (b - a + 24) % 24; };
        const now = span(s.highRiskFrom, s.highRiskTo);
        const next = key === "highRiskFrom" ? span(value, s.highRiskTo) : span(s.highRiskFrom, value);
        return next < now;
      }
      case "pauseMinutes":
      case "lockDelayMinutes":
      case "afterPauseLockMinutes":
        return Number(value) < Number(s[key]);
      default:
        return false;
    }
  }

  function addedKey(kind, key) { return kind + ":" + key; }

  function markAdded(state, kind, key, now) {
    state.added[addedKey(kind, key)] = now || Date.now();
  }

  /** Added within the last 10 minutes, and no real pause since: can be removed at once. */
  function isFresh(state, kind, key, now) {
    now = now || Date.now();
    const at = state.added[addedKey(kind, key)];
    return !!at && now - at < FRESH_MS && lastRealPause(state) < at;
  }

  function readyTime(state, now) {
    now = now || Date.now();
    const delay = Math.max(0, Number(state.settings.lockDelayMinutes) || 0) * 60000;
    return Math.max(now + delay, lockoutUntil(state));
  }

  /** Hold a loosening change. kind: "unwatch" | "unwatchapp" | "setting". */
  function requestChange(state, change, now) {
    now = now || Date.now();
    prunePending(state, now);
    const same = state.pending.find((p) => p.kind === change.kind && p.key === change.key);
    if (same) {
      same.value = change.value;
      same.label = change.label || same.label;
      return same;
    }
    const p = { id: now + Math.floor(Math.random() * 1000), kind: change.kind, key: change.key, value: change.value, label: change.label || "", requestedAt: now, readyAt: readyTime(state, now) };
    state.pending.push(p);
    return p;
  }

  function prunePending(state, now) {
    now = now || Date.now();
    state.pending = state.pending.filter((p) => p.readyAt + PENDING_TTL_MS > now);
  }

  function cancelChange(state, id) {
    state.pending = state.pending.filter((p) => p.id !== id);
  }

  /** Apply a held change once it's ready. Returns true if applied. */
  function applyChange(state, id, now) {
    now = now || Date.now();
    const p = state.pending.find((x) => x.id === id);
    if (!p || p.readyAt > now || lockoutUntil(state) > now) return false;
    if (p.kind === "unwatch") {
      state.watch = state.watch.filter((w) => cleanEntry(w) !== p.key);
    } else if (p.kind === "unwatchapp") {
      state.watchApps = state.watchApps.filter((a) => a.pkg !== p.key);
    } else if (p.kind === "setting") {
      state.settings[p.key] = p.value;
    }
    delete state.added[addedKey(p.kind === "unwatchapp" ? "app" : "watch", p.key)];
    cancelChange(state, id);
    return true;
  }

  g.PauseCore = {
    QUICK_RETURN_MS, MAX_PAUSE_MINUTES, PASS_MS, DEFAULT_WATCH, DEFAULT_WATCH_APPS,
    FRESH_MS, PENDING_TTL_MS, lockoutUntil, isLoosening, markAdded, isFresh, readyTime, requestChange, prunePending, cancelChange, applyChange,
    defaults, normalize, cleanEntry, parseUrl, match, matchText, matchAll, searchTerms, isRecovery, clamp, escalation,
    startPause, finishPause, grantPass, hasPass, stats, safeUrl,
    loadBuiltin, builtinLoaded, builtinCounts, builtinSite, builtinText, builtinUrl, isBuiltinHit, isSearchHit, tokens, searchHitKey,
    safeSearchUrl, inHighRisk, check, checkText, rateUrge, logSlip,
    TRIAL_DAYS, PRICE, access, isLocked, unlock,
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
