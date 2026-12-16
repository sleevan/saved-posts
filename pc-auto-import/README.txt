Automatic import of newly saved Reddit posts
============================================

Reddit blocks GitHub's servers and web pages from reading your saved feed, so a tiny
scheduled task on this PC fetches it instead (every 3 hours and when you sign in).
It puts the feed in your saved-posts GitHub repo, and the app adds any new posts the
next time it opens, on any synced device.

Setup (once): double-click "Set up auto-import.cmd" and paste, when asked:
  1. Your Reddit "saved" RSS link (old.reddit.com/prefs/feeds, "saved" row, copy the RSS link)
  2. Your GitHub token for saved-posts (the same one you pasted into the app works)
Both are stored encrypted for your Windows account only (config.json) and are never shown.

- "Run import now.cmd"     fetches right away and shows the result.
- "Remove auto-import.cmd" stops it and deletes the stored link and token.
- last-run.log             shows what happened on each run.
