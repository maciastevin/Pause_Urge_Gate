/* Pause — background worker. Watches top-level navigations and sends
 * watched sites to the gate page instead. Also keeps search engines on
 * SafeSearch and listens for pages that label themselves as adult. */
importScripts("gate/core.js");

const GATE = chrome.runtime.getURL("gate/index.html");

let builtinReady = null;
function ensureBuiltin() {
  if (!builtinReady) {
    builtinReady = Promise.all([
      fetch(chrome.runtime.getURL("gate/builtin/sites.txt")).then((r) => r.text()),
      fetch(chrome.runtime.getURL("gate/builtin/terms.txt")).then((r) => r.text()),
    ]).then(([a, b]) => PauseCore.loadBuiltin(a, b)).catch(() => { builtinReady = null; });
  }
  return builtinReady;
}
ensureBuiltin();

async function getState() {
  const r = await chrome.storage.local.get("state");
  return PauseCore.normalize(r.state);
}

async function recordIncognito() {
  const allowed = await chrome.extension.isAllowedIncognitoAccess();
  const r = await chrome.storage.local.get("env");
  const env = Object.assign({}, r.env || {}, { incognitoAllowed: allowed, platform: "extension" });
  await chrome.storage.local.set({ env });
}

chrome.runtime.onInstalled.addListener(async (details) => {
  const r = await chrome.storage.local.get("state");
  if (!r.state) await chrome.storage.local.set({ state: PauseCore.defaults() });
  await recordIncognito();
  if (details.reason === "install") chrome.tabs.create({ url: GATE });
});
chrome.runtime.onStartup.addListener(recordIncognito);

chrome.action.onClicked.addListener(() => chrome.tabs.create({ url: GATE }));

async function sendToGate(tabId, url, hit) {
  const gate = GATE + "?mode=pause&target=" + encodeURIComponent(url) + "&hit=" + encodeURIComponent(hit);
  try {
    await chrome.tabs.update(tabId, { url: gate });
  } catch (e) {
    /* tab went away */
  }
}

const lastSafe = new Map();

async function check(details) {
  if (details.frameId !== 0) return;
  const url = details.url || "";
  if (!/^https?:/i.test(url)) return;
  await ensureBuiltin();
  const state = await getState();
  const hit = PauseCore.check(url, state);
  if (hit) {
    const pausing = state.activePause && state.activePause.endsAt > Date.now();
    if (!pausing && PauseCore.hasPass(state, hit)) return;
    return sendToGate(details.tabId, url, hit);
  }
  if (state.settings.safeSearch !== false) {
    const safe = PauseCore.safeSearchUrl(url);
    const last = lastSafe.get(details.tabId);
    // Guard: if a site strips the parameter again, don't reload it in a loop.
    if (safe && !(last && last.url === safe && Date.now() - last.at < 15000)) {
      lastSafe.set(details.tabId, { url: safe, at: Date.now() });
      try { await chrome.tabs.update(details.tabId, { url: safe }); } catch (e) { /* gone */ }
    }
  }
}

chrome.webNavigation.onBeforeNavigate.addListener(check);
chrome.webNavigation.onCommitted.addListener(check);
chrome.webNavigation.onHistoryStateUpdated.addListener(check);

// The content script reports pages that call themselves adult (RTA label or rating meta).
chrome.runtime.onMessage.addListener((msg, sender) => {
  if (!msg || msg.type !== "adult-page" || !sender.tab || sender.frameId !== 0) return;
  (async () => {
    const state = await getState();
    if (state.settings.builtinProtection === false) return;
    const url = sender.tab.url || msg.url || "";
    const host = PauseCore.parseUrl(url).host;
    const hit = "builtin:" + host;
    const pausing = state.activePause && state.activePause.endsAt > Date.now();
    if (!pausing && PauseCore.hasPass(state, hit)) return;
    sendToGate(sender.tab.id, url, hit);
  })();
});

// YouTube Restricted Mode, via the YouTube-Restrict request header Google documents for this.
const YT_RULE = {
  id: 1,
  priority: 1,
  action: { type: "modifyHeaders", requestHeaders: [{ header: "YouTube-Restrict", operation: "set", value: "Strict" }] },
  condition: { requestDomains: ["youtube.com", "youtubei.googleapis.com", "youtube.googleapis.com", "youtube-nocookie.com"], resourceTypes: ["main_frame", "sub_frame", "xmlhttprequest"] },
};

async function syncYouTubeRule() {
  const state = await getState();
  const on = state.settings.safeSearch !== false;
  try {
    await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: [1], addRules: on ? [YT_RULE] : [] });
  } catch (e) { /* older browser */ }
}
syncYouTubeRule();
chrome.storage.onChanged.addListener((c) => { if (c.state) syncYouTubeRule(); });
