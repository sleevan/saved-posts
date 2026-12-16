// Adds newly saved Reddit posts to data/saves.json (run from a checkout of the sync-data branch).
// Reads the private "saved" feed link from the REDDIT_FEED_URL secret. Never prints that link.
import { readFileSync, writeFileSync, existsSync } from "node:fs";

const FILE = process.argv[2] || "data/saves.json";
const NONE = "Uncategorised";
const feed = (process.env.REDDIT_FEED_URL || "").trim();
if (!feed) { console.log("REDDIT_FEED_URL secret is not set yet. Nothing to do."); process.exit(0); }
if (!existsSync(FILE)) { console.log(`${FILE} doesn't exist yet. Turn on sync in the app first. Nothing to do.`); process.exit(0); }

// Accept the .rss link from Reddit's preferences and ask for the JSON version of the same feed.
const url = new URL(feed.replace(/saved(\.rss|\.json)?(?=\?|$)/, "saved.json"));
if (!/(^|\.)reddit\.com$/.test(url.hostname)) { console.error("REDDIT_FEED_URL isn't a reddit.com link."); process.exit(1); }
url.searchParams.set("limit", "100");
url.searchParams.set("raw_json", "1");

// Reddit blocks some servers; try the JSON feed on both hosts, then the RSS version.
const UA = "saved-posts-sync/1.0 (personal saved-post organiser)";
const decode = s => String(s || "").replace(/<[^>]+>/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, "&");
function fromRss(xml) { // Atom feed -> same shape as the JSON listing
  return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(([, e]) => {
    const tag = n => (e.match(new RegExp(`<${n}[^>]*>([\\s\\S]*?)<\/${n}>`)) || [])[1] || "";
    const id = decode(tag("id")), link = (e.match(/<link href="([^"]+)"/) || [])[1] || "";
    const sub = (e.match(/<category term="([^"]+)"/) || [])[1] || "";
    const permalink = link.replace(/^https?:\/\/[^/]+/, "");
    const kind = id.slice(0, 2);
    const content = decode(decode(tag("content"))).replace(/submitted by[\s\S]*$/, "").replace(/\s+/g, " ").trim();
    return { kind, data: { name: id, subreddit: sub, title: decode(tag("title")), link_title: decode(tag("title")), permalink, url: "", body: content, selftext: content,
      created_utc: Date.parse(decode(tag("published") || tag("updated"))) / 1000 || 0 } };
  });
}
let children = null, lastErr = "";
for (const host of ["old.reddit.com", "www.reddit.com"]) {
  for (const fmt of ["json", "rss"]) {
    const u = new URL(url); u.hostname = host; u.pathname = u.pathname.replace(/saved\.json$/, "saved." + fmt);
    try {
      const res = await fetch(u, { headers: { "User-Agent": UA, Accept: fmt === "json" ? "application/json" : "application/atom+xml" } });
      if (!res.ok) { lastErr = `${host} ${fmt}: ${res.status} ${res.statusText}`; console.log("Tried " + lastErr); continue; }
      children = fmt === "json" ? (((await res.json()).data || {}).children || []) : fromRss(await res.text());
      console.log(`Read the ${fmt} feed from ${host}.`); break;
    } catch (e) { lastErr = `${host} ${fmt}: ${e.message}`; console.log("Tried " + lastErr); }
  }
  if (children) break;
}
if (!children) { console.error("Reddit blocked every attempt. Last: " + lastErr); process.exit(1); }
console.log(`Feed has ${children.length} saved items.`);

const db = JSON.parse(readFileSync(FILE, "utf8"));
if (!db.items || !Array.isArray(db.categories)) { console.error(`${FILE} isn't data from the app.`); process.exit(1); }

const clean = s => String(s || "").replace(/\s+/g, " ").trim();
const STOP = new Set("a an the and or of to for in on with your you my i is it this that how what which from by at as be are was do does any all about some there their them".split(" "));
const GENERIC = "video thread list guide recipe news visual chart study post someone people players community favourite favorite best tips tip how where which why what one first several various available good make build reddit image photo poll results discussion question asking asked give share shares sharing name names ask";
const toks = s => { const out = new Set(); for (let w of (s.toLowerCase().match(/[a-z0-9]+/g) || [])) { if (STOP.has(w)) continue; for (const suf of ["ing", "es", "s", "ed"]) if (w.length > 4 && w.endsWith(suf)) { w = w.slice(0, -suf.length); break; } out.add(w); } return out; };
const GEN = toks(GENERIC);
// A summary that adds at most one new word to the title is left blank.
const repeatsTitle = (title, summary) => { const t = toks(title); let n = 0; for (const w of toks(summary)) if (!t.has(w) && !GEN.has(w)) n++; return n <= 1; };
const shorten = (s, n = 160) => s.length > n ? s.slice(0, n - 3).replace(/\s+\S*$/, "") + "…" : s;

const KEYWORDS = [
  [/\b(d&d|dnd|5e|roll20|foundry|dungeon master|\bdm\b|phandelver|owlbear)/i, /D&D/],
  [/\b(recipe|bread|sourdough|coffee|espresso|bake|baking|cook|sauce)/i, /Cooking/],
  [/\b(solo|ttrpg|osr|ironsworn|oracle|dungeon world|savage worlds|dcc)/i, /Other tabletop/],
  [/\b(board ?game|card game|lcg|tcg|miniature|warband|3d print)/i, /Board/],
  [/\b(prompt|chatgpt|gpt|claude|\bai\b|n8n|automation|llm)/i, /AI prompts/],
  [/\b(anbernic|miyoo|retro|emulat|rom|handheld|gba)/i, /Retro/],
  [/\b(vr|oculus|quest|meta quest|virtual reality|steamvr|pcvr)\b/i, /^VR$/],
  [/\b(steam|playstation|xbox|nintendo|metroidvania|jrpg|roguelite|gaming)/i, /^Video games/],
  [/\b(kindle|kobo|koreader|e-?reader|book|novel)/i, /Books/],
  [/\b(sleep|meditat|health|pain|stretch|supplement)/i, /Health/],
  [/\b(habit|mindset|motivat|discipline|charisma|social)/i, /Mindset/],
  [/\b(mix|master|eq|synth|guitar|daw|song)/i, /Music/],
  [/\b(film|movie|documentar|cinema)/i, /Films/],
  [/\b(money|finance|budget|frugal|invest|salary|raise|tax|stocks?|deal|clearance)\b/i, /^Money/],
  [/\b(home|diy|house|furniture|woodwork|repair|clean|garden|ikea)/i, /^Home/],
  [/\b(lpt|tip|hack|lifehack)/i, /^Life hacks/],
];
const items = Object.values(db.items);
function suggest(sub, title) {
  const n = {};
  for (const x of items) if (x.subreddit.toLowerCase() === sub.toLowerCase() && x.category !== NONE) n[x.category] = (n[x.category] || 0) + 1;
  const best = Object.entries(n).sort((a, b) => b[1] - a[1])[0];
  if (best) return best[0];
  for (const [re, catRe] of KEYWORDS) if (re.test(sub + " " + title)) { const c = db.categories.find(c => catRe.test(c.name)); if (c) return c.name; }
  return db.categories.some(c => c.name === NONE) ? NONE : db.categories[db.categories.length - 1].name;
}

const now = new Date().toISOString();
let added = 0, skipped = 0;
for (const { kind, data: d } of children) {
  if (kind !== "t1" && kind !== "t3") continue;
  const id = d.name;
  if (db.items[id]) { if (db.items[id].status === "deleted") skipped++; continue; } // already here, or deleted: never brought back
  const comment = kind === "t1";
  const title = clean(comment ? d.link_title : d.title) || "(no title)";
  const excerpt = comment ? clean(d.body).slice(0, 600) : "";
  const body = comment ? excerpt : clean(d.selftext);
  let summary = body ? shorten(body) : "";
  if (summary && repeatsTitle(title, summary)) summary = "";
  const link = comment ? "" : (d.url || "");
  db.items[id] = {
    id, kind: comment ? "comment" : "post", subreddit: d.subreddit || "", title,
    url: "https://www.reddit.com" + (d.permalink || ""), link_url: /^https?:\/\//.test(link) && !link.includes(d.permalink || "\u0000") ? link : "",
    created_utc: d.created_utc ? new Date(d.created_utc * 1000).toISOString().replace(".000Z", "+00:00") : "",
    excerpt, summary, category: suggest(d.subreddit || "", title), tags: [], status: "active",
    imported_at: now, updated_at: now, needs_review: true, source: "auto-import",
  };
  added++;
}
console.log(`Added ${added} new, skipped ${skipped} you deleted.`);
if (added) { db.saved_at = now; writeFileSync(FILE, JSON.stringify(db, null, 1)); }
writeFileSync(process.env.GITHUB_OUTPUT || "/dev/null", `added=${added}\n`, { flag: "a" });
