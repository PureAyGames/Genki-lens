# Genki Lens

Browser extension that rewrites English manhua/manhwa/manga speech bubbles into simple Japanese at your Genki lesson level, using DeepSeek or Gemini vision.

## Install
1. Download [main.zip](https://github.com/PureAyGames/genki-lens/archive/refs/heads/main.zip) (or `git clone` it) and unzip.
2. Go to `chrome://extensions` (Vivaldi, Brave, Edge, Chrome), turn on Developer mode, click **Load unpacked**, pick the folder with `manifest.json`.
3. Open Genki Lens settings: add your API key and import your word list (`genki-data.json`, or any CSV/JSON/Anki export).

## Updates
- Prompt changes arrive automatically every hour, or instantly with **Pull updates now** in the menu.
- Code updates: the menu shows when a new version is out. On Windows with a git clone, run `tools\update.ps1 -Install` once and it updates itself hourly.
