package app.pause.urgegate

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONObject

/**
 * Native port of the matching rules in browser-extension/gate/core.js.
 * Keep the two in sync.
 */
object PauseCore {
    val DEFAULT_WATCH = listOf(
        "pornhub.com", "xvideos.com", "xnxx.com", "xhamster.com", "redtube.com",
        "youporn.com", "spankbang.com", "onlyfans.com", "chaturbate.com",
        "porn", "xxx", "nsfw", "hentai",
    )

    private val scheme = Regex("^[a-z][a-z0-9+.-]*://")
    private val port = Regex(":\\d+$")

    fun clean(x: String): String =
        x.trim().lowercase().replace(scheme, "").removePrefix("www.").trimEnd('/')

    /** Returns host and host+path (no query string) for a URL or address-bar text. */
    fun parse(url: String): Pair<String, String> {
        val u = url.trim().lowercase().replace(scheme, "")
        val cut = u.indexOfFirst { it == '/' || it == '?' || it == '#' }
        val host = (if (cut < 0) u else u.substring(0, cut)).removePrefix("www.").replace(port, "")
        val rest = if (cut < 0) "" else u.substring(cut)
        val q = rest.indexOfFirst { it == '?' || it == '#' }
        val path = if (q < 0) rest else rest.substring(0, q)
        return Pair(host, host + path)
    }

    fun match(url: String, watch: List<String>): String? {
        val (host, hostPath) = parse(url)
        if (host.isEmpty()) return null
        for (raw in watch) {
            val e = clean(raw)
            if (e.isEmpty()) continue
            if (e.contains('/')) {
                if (hostPath.startsWith(e) || hostPath.contains(".$e")) return e
            } else if (e.contains('.')) {
                if (host == e || host.endsWith(".$e")) return e
            } else if (stripSizes(hostPath).contains(e)) {
                return e
            }
        }
        return null
    }

    private val sizes = Regex("x{2,}[ls]\\b", RegexOption.IGNORE_CASE)
    private val sizeToken = Regex("^x{2,}[ls]$")

    /** Clothing sizes ("xxxl") shouldn't trip the "xxx" keyword. */
    fun stripSizes(t: String): String = t.replace(sizes, " ")

    val DEFAULT_WATCH_APPS = setOf("com.twitter.android", "com.reddit.frontpage", "com.tumblr")

    fun watchApps(state: JSONObject?): Set<String> {
        val arr = state?.optJSONArray("watchApps") ?: return DEFAULT_WATCH_APPS
        val out = HashSet<String>()
        for (i in 0 until arr.length()) {
            val pkg = arr.optJSONObject(i)?.optString("pkg", "") ?: ""
            if (pkg.isNotBlank()) out.add(pkg)
        }
        return out
    }

    private val SEARCH_PARAMS = setOf("q", "query", "search_query", "search", "p", "text", "k", "wd", "term", "keywords", "kw")
    private val RECOVERY_WORDS = setOf(
        "quit", "quitting", "stop", "stopping", "addiction", "addicted", "addict", "recovery", "recover",
        "overcome", "nofap", "sober", "sobriety", "therapy", "therapist", "blocker", "support", "relapse",
    )
    private val nonWord = Regex("[^a-z0-9]+")

    fun isRecovery(text: String): Boolean =
        text.lowercase().split(nonWord).any { it in RECOVERY_WORDS }

    fun searchTerms(url: String): String {
        val qi = url.indexOf('?')
        if (qi < 0) return ""
        val out = ArrayList<String>()
        for (pair in url.substring(qi + 1).substringBefore('#').split('&')) {
            val eq = pair.indexOf('=')
            if (eq < 0) continue
            if (pair.substring(0, eq).lowercase() !in SEARCH_PARAMS) continue
            val raw = pair.substring(eq + 1).replace('+', ' ')
            val v = try {
                java.net.URLDecoder.decode(raw, "UTF-8")
            } catch (e: Exception) {
                raw
            }
            if (v.isNotBlank()) out.add(v)
        }
        return out.joinToString(" ")
    }

    /** Free text (a search) against the watch list. See matchText in core.js. */
    fun matchText(text: String, watch: List<String>): String? {
        val t = text.lowercase()
        if (t.isBlank() || isRecovery(t)) return null
        val squashed = t.replace(nonWord, "")
        for (raw in watch) {
            val e = clean(raw)
            if (e.isEmpty()) continue
            if (!e.contains('/') && !e.contains('.')) {
                if (stripSizes(t).contains(e)) return e
            } else {
                val name = e.substringBefore('/').substringBefore('.')
                if (name.length >= 4 && squashed.contains(name)) return e
            }
        }
        return null
    }

    fun matchAll(url: String, watch: List<String>): String? =
        match(url, watch) ?: matchText(searchTerms(url), watch)

    /* --------------------- built-in protection (see core.js) --------------------- */

    private class Builtin(val sites: HashSet<String>, val roots: List<String>, val words: HashSet<String>, val phrases: List<List<String>>)

    @Volatile
    private var builtin: Builtin? = null

    private val LEET = mapOf('0' to 'o', '1' to 'i', '3' to 'e', '4' to 'a', '5' to 's', '7' to 't', '@' to 'a', '$' to 's', '!' to 'i')
    private val marks = Regex("\\p{Mn}+")

    private fun deleet(s: String): String {
        val sb = StringBuilder(s.length)
        for (c in s) sb.append(LEET[c] ?: c)
        return sb.toString()
    }

    private fun normWord(w: String): String = deleet(w.lowercase()).replace(nonWord, "")

    /** Loads the hidden lists from the app's assets once. Safe to call often. */
    fun ensureBuiltin(ctx: Context) {
        if (builtin != null) return
        synchronized(this) {
            if (builtin != null) return
            try {
                val sites = HashSet<String>(60000)
                ctx.assets.open("gate/builtin/sites.txt").bufferedReader().useLines { lines ->
                    lines.forEach { l -> val t = l.trim().lowercase(); if (t.isNotEmpty() && t[0] != '#') sites.add(t) }
                }
                val roots = ArrayList<String>(); val words = HashSet<String>(); val phrases = ArrayList<List<String>>()
                ctx.assets.open("gate/builtin/terms.txt").bufferedReader().useLines { lines ->
                    lines.forEach { l ->
                        val t = l.trim().lowercase()
                        if (t.isEmpty() || t[0] == '#') return@forEach
                        when {
                            t[0] == '*' -> roots.add(normWord(t.substring(1)))
                            t.contains(' ') -> phrases.add(t.split(Regex("\\s+")).map { normWord(it) })
                            else -> words.add(normWord(t))
                        }
                    }
                }
                builtin = Builtin(sites, roots, words, phrases)
            } catch (e: Exception) {
                // assets missing: built-in protection stays off
            }
        }
    }

    fun tokens(text: String): List<String> {
        var t = text.lowercase()
        t = java.text.Normalizer.normalize(t, java.text.Normalizer.Form.NFD).replace(marks, "")
        val raw = deleet(t).split(nonWord).filter { it.isNotEmpty() }
        val out = ArrayList<String>()
        var run = ""
        for (w in raw) {
            if (w.length == 1) { run += w; continue }
            if (run.isNotEmpty()) out.add(run)
            run = ""
            out.add(w)
        }
        if (run.isNotEmpty()) out.add(run)
        return out.filter { !sizeToken.matches(it) }
    }

    private val SAFE_PHRASES = listOf(
        listOf("blue", "tit"), listOf("blue", "tits"), listOf("great", "tit"), listOf("great", "tits"), listOf("coal", "tit"),
        listOf("pussy", "willow"), listOf("pussy", "cat"), listOf("pussy", "cats"), listOf("pussycat", "dolls"),
    )
    private val TOPIC_WORDS = setOf("porn", "porno", "pornography", "sex", "sexual", "masturbation", "masturbating", "masturbate", "fap", "fapping", "nofap", "pmo", "nsfw", "xxx", "lust")

    private fun dropSafe(toks: List<String>): List<String> {
        val out = toks.toMutableList()
        for (ph in SAFE_PHRASES) {
            var i = 0
            while (i + ph.size <= out.size) {
                if (ph.indices.all { out[i + it] == ph[it] }) {
                    repeat(ph.size) { out.removeAt(i) }
                    out.add(i, "_")
                }
                i++
            }
        }
        return out
    }

    /** See searchHit in core.js: a recovery search only pauses on something beyond the topic words. */
    private fun searchHit(toks0: List<String>): Boolean {
        var toks = dropSafe(toks0)
        if (toks.any { it in RECOVERY_WORDS }) toks = toks.filter { it !in RECOVERY_WORDS && it !in TOPIC_WORDS }
        return termHit(toks)
    }

    private fun shortHash(t: String): String {
        var h = 0
        for (c in t) h = h * 31 + c.code
        return java.lang.Long.toString(h.toLong() and 0xffffffffL, 36)
    }

    fun searchHitKey(text: String): String = "builtin:search:" + shortHash(tokens(text).joinToString(" "))

    private fun termHit(toks: List<String>): Boolean {
        val b = builtin ?: return false
        if (toks.isEmpty()) return false
        for (w in toks) {
            if (w in b.words) return true
            for (r in b.roots) if (w.contains(r)) return true
        }
        for (ph in b.phrases) {
            var i = 0
            while (i + ph.size <= toks.size) {
                var ok = true
                for (j in ph.indices) if (toks[i + j] != ph[j]) { ok = false; break }
                if (ok) return true
                i++
            }
        }
        return false
    }

    fun builtinSite(host: String): String? {
        val b = builtin ?: return null
        val parts = host.lowercase().removePrefix("www.").split('.')
        for (i in 0 until parts.size - 1) {
            val d = parts.subList(i, parts.size).joinToString(".")
            if (d in b.sites) return d
        }
        return null
    }

    fun builtinText(text: String): Boolean = builtin != null && searchHit(tokens(text))

    fun builtinUrl(url: String): String? {
        if (builtin == null) return null
        val (host, hostPath) = parse(url)
        if (host.isEmpty()) return null
        builtinSite(host)?.let { return "builtin:$it" }
        if (searchHit(tokens(hostPath.replace('/', ' ')))) return "builtin:$host"
        val q = searchTerms(url)
        if (builtinText(q)) return searchHitKey(q)
        return null
    }

    private fun builtinOn(state: JSONObject?): Boolean =
        state?.optJSONObject("settings")?.optBoolean("builtinProtection", true) != false

    /** Everything Pause watches: the user's list, then built-in protection. */
    fun check(url: String, state: JSONObject?): String? =
        matchAll(url, watchList(state)) ?: if (builtinOn(state)) builtinUrl(url) else null

    fun checkText(text: String, state: JSONObject?): String? =
        matchText(text, watchList(state)) ?: if (builtinOn(state) && builtinText(text)) searchHitKey(text) else null

    fun watchList(state: JSONObject?): List<String> {
        val arr = state?.optJSONArray("watch") ?: return DEFAULT_WATCH
        val out = ArrayList<String>(arr.length())
        for (i in 0 until arr.length()) {
            val s = arr.optString(i, "")
            if (s.isNotBlank()) out.add(s)
        }
        return out
    }

    fun hasPass(state: JSONObject?, hit: String, now: Long): Boolean {
        val passes = state?.optJSONObject("passes") ?: return false
        return passes.optDouble(hit, 0.0) > now.toDouble()
    }
}

/** The JSON state the gate UI keeps, stored in SharedPreferences. */
object PauseStore {
    private const val PREFS = "pause"
    const val KEY = "state"

    fun prefs(ctx: Context): SharedPreferences =
        ctx.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun load(ctx: Context): String? = prefs(ctx).getString(KEY, null)

    fun save(ctx: Context, json: String) {
        prefs(ctx).edit().putString(KEY, json).apply()
    }

    fun parsed(ctx: Context): JSONObject? {
        val raw = load(ctx) ?: return null
        return try {
            JSONObject(raw)
        } catch (e: Exception) {
            null
        }
    }
}
