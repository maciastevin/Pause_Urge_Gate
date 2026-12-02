/* Pause — reports pages that label themselves as adult (the RTA label or a
 * rating meta tag), so a site no list knows still gets a pause. */
(function () {
  function looksAdult() {
    const metas = document.querySelectorAll('meta[name="rating" i], meta[name="RATING"], meta[http-equiv="pics-label" i]');
    for (const m of metas) {
      const c = String(m.getAttribute("content") || "").toLowerCase();
      if (c.indexOf("rta-5042-1996-1400-1577-rta") >= 0 || c === "adult" || c === "mature" || c.indexOf("restricted to adults") >= 0) return true;
    }
    return false;
  }
  function report() {
    if (looksAdult()) chrome.runtime.sendMessage({ type: "adult-page", url: location.href });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", report, { once: true });
  else report();
})();
