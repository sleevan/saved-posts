// ==UserScript==
// @name         Saved posts: send new Reddit saves to the app
// @namespace    https://sleevan.github.io/saved-posts/
// @version      1.0
// @description  While you're signed in to Reddit, sends your latest saved posts to the Saved posts app (through your GitHub repo).
// @match        https://www.reddit.com/*
// @match        https://old.reddit.com/*
// @match        https://new.reddit.com/*
// @match        https://sh.reddit.com/*
// @match        https://m.reddit.com/*
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @connect      api.github.com
// @connect      old.reddit.com
// @connect      www.reddit.com
// @run-at       document-idle
// @updateURL    https://sleevan.github.io/saved-posts/reddit-sync.user.js
// @downloadURL  https://sleevan.github.io/saved-posts/reddit-sync.user.js
// ==/UserScript==

(function () {
  "use strict";
  const OWNER = "sleevan", REPO = "saved-posts", BRANCH = "sync-data", PATH = "data/reddit-feed.json";
  const EVERY_MS = 5 * 60 * 1000; // check at most every 5 minutes
  if (window.top !== window.self) return;

  function gm(opts) {
    return new Promise((resolve, reject) => GM_xmlhttpRequest({ ...opts, onload: resolve, onerror: () => reject(new Error("network error")), ontimeout: () => reject(new Error("timed out")), timeout: 30000 }));
  }
  function toast(text, isError) {
    const d = document.createElement("div");
    d.textContent = text;
    d.style.cssText = "position:fixed;z-index:2147483647;left:50%;bottom:24px;transform:translateX(-50%);max-width:90vw;padding:10px 16px;border-radius:12px;" +
      "font:500 14px/1.35 system-ui,sans-serif;color:#fff;box-shadow:0 6px 24px rgba(0,0,0,.25);background:" + (isError ? "#b3261e" : "#1f3d2b");
    document.body.appendChild(d);
    setTimeout(() => d.remove(), isError ? 9000 : 4500);
  }
  const b64 = s => { const bytes = new TextEncoder().encode(s); let bin = ""; for (const b of bytes) bin += String.fromCharCode(b); return btoa(bin); };
  const unb64 = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, "")), c => c.charCodeAt(0)));

  function askToken() {
    const t = prompt("Saved posts app: paste your GitHub token (the same kind the app uses: Contents read and write on " + OWNER + "/" + REPO + "). It's stored only in this browser's script storage.");
    if (t && t.trim()) { GM_setValue("token", t.trim()); GM_setValue("lastRun", 0); return t.trim(); }
    return "";
  }

  async function readSaved() {
    const tries = [];
    const urls = ["https://old.reddit.com/user/me/saved.json?limit=100&raw_json=1", location.origin + "/user/me/saved.json?limit=100&raw_json=1"];
    for (const url of urls) {
      try {
        // Same-site requests carry your Reddit sign-in. Try the page's own fetch first when it's the same host.
        let status, text;
        if (url.startsWith(location.origin)) { const r = await fetch(url, { credentials: "include", cache: "no-store" }); status = r.status; text = await r.text(); }
        else { const r = await gm({ method: "GET", url, headers: { Accept: "application/json" } }); status = r.status; text = r.responseText; }
        if (status !== 200 || !/^\s*\{/.test(text)) { tries.push(new URL(url).host + " " + status); continue; }
        const kids = (JSON.parse(text).data || {}).children || [];
        return kids.filter(c => c.kind === "t1" || c.kind === "t3").map(({ kind, data: d }) => ({ kind, data: {
          name: d.name, subreddit: d.subreddit, title: d.title || "", link_title: d.link_title || "", permalink: d.permalink || "",
          url: d.url || "", body: d.body || "", selftext: d.selftext || "", created_utc: d.created_utc } }));
      } catch (e) { tries.push(new URL(url).host + " " + e.message); }
    }
    throw new Error("Couldn't read your saved posts (" + tries.join(", ") + "). Are you signed in to Reddit?");
  }

  async function gh(token, method, path, body) {
    const r = await gm({ method, url: `https://api.github.com/repos/${OWNER}/${REPO}${path}`, data: body ? JSON.stringify(body) : undefined,
      headers: { Authorization: "Bearer " + token, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", ...(body ? { "Content-Type": "application/json" } : {}) } });
    if (r.status === 404 && method === "GET") return null;
    if (r.status === 401) { const e = new Error("GitHub didn't accept the token. Use the Tampermonkey menu to set a new one."); e.badToken = true; throw e; }
    if (r.status === 403) throw new Error("The GitHub token can't write to " + REPO + ". It needs Contents: Read and write.");
    if (r.status === 409 || r.status === 422) { const e = new Error("conflict"); e.conflict = true; throw e; }
    if (r.status < 200 || r.status > 299) throw new Error("GitHub said " + r.status + ".");
    return JSON.parse(r.responseText || "null");
  }

  async function run(manual) {
    if (!manual && Date.now() - (GM_getValue("lastRun", 0) || 0) < EVERY_MS) return;
    let token = GM_getValue("token", "");
    if (!token) { if (!manual && GM_getValue("asked", false)) return; GM_setValue("asked", true); token = askToken(); if (!token) return; }
    GM_setValue("lastRun", Date.now());
    try {
      const children = await readSaved();
      const ids = children.map(c => c.data.name).join(",");
      for (let attempt = 0; attempt < 3; attempt++) {
        const file = await gh(token, "GET", `/contents/${PATH}?ref=${BRANCH}`);
        let oldIds = "", known = new Set();
        if (file) { try { const old = JSON.parse(unb64(file.content)); const k = ((old.feed || {}).data || {}).children || []; oldIds = k.map(c => c.data.name).join(","); k.forEach(c => known.add(c.data.name)); } catch (e) { /* replace a bad file */ } }
        if (oldIds === ids) { if (manual) toast("Saved posts app: no new saves."); return; }
        const fresh = children.filter(c => !known.has(c.data.name)).length;
        const doc = { fetched_at: new Date().toISOString().replace(/\.\d+Z$/, "Z"), source: "browser", feed: { data: { children } } };
        try {
          await gh(token, "PUT", `/contents/${PATH}`, { message: `Reddit saves from the browser (${children.length} items)`, content: b64(JSON.stringify(doc, null, 1)), branch: BRANCH, ...(file ? { sha: file.sha } : {}) });
          toast(fresh ? `Saved posts app: sent ${fresh} new save${fresh === 1 ? "" : "s"}.` : "Saved posts app: updated your saves list.");
          return;
        } catch (e) { if (!e.conflict) throw e; }
      }
      throw new Error("GitHub kept reporting a conflict. It'll try again next time.");
    } catch (e) {
      if (e.badToken) GM_setValue("token", "");
      toast("Saved posts app: " + e.message, true);
      console.warn("[saved-posts sync]", e);
    }
  }

  GM_registerMenuCommand("Send new saves to the app now", () => run(true));
  GM_registerMenuCommand("Set GitHub token", () => { if (askToken()) run(true); });
  run(false);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") run(false); });
})();
