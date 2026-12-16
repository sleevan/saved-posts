# Saved.

A small, single-file web app for browsing and organising my saved Reddit posts.

**Live:** https://sleevan.github.io/saved-posts/

- Browse by category, search, and jump anywhere with Ctrl+K.
- Move, tag, edit titles, summaries and quotes; create, rename, reorder and remove categories.
- Deleting a post keeps it on a hidden skip list, so re-importing saved pages never brings it back.
- Import pages saved from `old.reddit.com/user/<me>/saved` (Ctrl+S).
- Changes are saved in the browser and, once connected, to a `my-saves.json` file on my computer.
- Sync across devices: edits are stored in `data/saves.json` on the `sync-data` branch of this repo (set up once per device with a fine-grained token limited to this repo).

Everything runs in the browser. There is no server and nothing is sent anywhere.
