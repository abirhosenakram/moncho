# moncho

**A fast, mobile-first web player for IPTV channel lists (M3U) with HLS support.**

`moncho` is a zero-build web app: a single `index.html` (channel browser and
player) plus a tiny Python stdlib HTTP server (`server.py`) that serves the
page and proxies M3U playlist requests. Channels are grouped by country and
category, searchable, favoritable and organizable into playlists, and can be
played directly in the browser — including HLS (`.m3u8`) streams via
[hls.js](https://github.com/video-dev/hls.js).

Repository: <https://github.com/abirhosenakram/moncho>

## Table of contents

- [Features](#features)
- [How it works](#how-it-works)
- [Repository layout](#repository-layout)
- [Requirements](#requirements)
- [Quick start](#quick-start)
- [HTTP API](#http-api)
- [Using the app](#using-the-app)
- [Notes](#notes)
- [License](#license)

## Features

- **Channel browser** with per-channel logo (`tvg-logo`), number and name;
  virtualized rendering, so long playlists stay smooth.
- **Tabs**: All / Favorites / Playlists / Categories (News, Sports, Movies,
  Music, Kids, Religious, Bangla, Hindi, English, Other).
- **Search** (debounced) by channel name or number.
- **Playlists**: create, rename, delete, reorder (move up) and toggle on/off.
  A playlist is an M3U source link plus picked channels; channels are
  deduplicated by URL.
- **Pick channels from any M3U**: fetch any http(s) M3U URL through
  `/api/get-channels`, browse it as country → category → channel, and add
  the selected channels to a playlist.
- **Favorites**: star channels (heart); stored in `localStorage`; the
  Favorites tab lists them.
- **Playback**: HTML5 video; HLS (`.m3u8`) via hls.js (low-latency mode,
  web worker) with native video fallback; live-edge rewind ("go live"),
  buffer-lag readout; HD badge (name match or observed HLS level ≥ 720p);
  play/pause, fit and fullscreen controls; screen wake lock handling.
- **Mobile-first**: safe-area insets, standalone-capable meta tags, dark
  theme.

## How it works

```
Browser (index.html)  --HTTP-->  server.py (localhost)
   |                                |
   | serves / and /index.html      | GET /api/get-channels[?url=<m3u>]
   |                                |   -> fetches the M3U (http/https only, max 30 MiB)
   |                                |   -> parses #EXTINF -> {"channels":[{name,logo,group,url}]}
```

The browser never fetches M3U playlists directly; all playlist requests go
through the moncho server, which parses the M3U and returns JSON.

## Repository layout

| File | Description |
| --- | --- |
| [`index.html`](index.html) | The entire UI: markup, CSS and JS in one file (~95 KB). |
| [`server.py`](server.py) | Dependency-free Python HTTP server (serves the UI and the playlist API). |
| [`LICENSE`](LICENSE) | GNU General Public License v3. |

## Requirements

- Python 3 (standard library only) to run `server.py`.
- Any modern browser with `fetch`, IndexedDB and CSS custom properties.
- Internet access for CDN-hosted assets: Google Fonts (Inter, Hind
  Siliguri), Font Awesome, and hls.js.

## Quick start

```bash
python3 server.py            # serves http://localhost:8765
```

Options:

- `--port <n>` — port (default `8765`)
- `--lan` — bind `0.0.0.0` so other devices on your Wi-Fi can connect

Open the printed URL, e.g. <http://localhost:8765>. `server.py` serves
`index.html` from its own directory.

## HTTP API

| Endpoint | Description |
| --- | --- |
| `GET /` | Serves `index.html`. |
| `GET /index.html` | Serves `index.html`. |
| `GET /api/get-channels` | Returns channels from the default playlist. |
| `GET /api/get-channels?url=<m3u-url>` | Fetches and parses `<m3u-url>`. |
| anything else | `404 Not found`. |

`GET /api/get-channels` responds with a JSON payload. On success:

```json
{"channels": [{"name": "CNN News", "logo": "https://…", "group": "General", "url": "https://…"}]}
```

If the playlist cannot be fetched (unreachable, non-http(s) URL, or larger
than 30 MiB), the endpoint answers with HTTP 502 and
`{"error": "..."}`.

Playlist rules:

- only `http` and `https` URLs are accepted;
- max 30 MiB per playlist;
- `#EXTINF` attributes `tvg-logo` → `logo` and `group-title` → `group`;
  the display name is the text after the first comma on the `#EXTINF` line.

## Using the app

1. The Default playlist is offered with the public iptv-org feed
   (<https://iptv-org.github.io/iptv/index.m3u>) as its M3U link; add it to
   load channels.
2. Browse with the tabs (All / Favorites / Playlists / Categories) or
   search by name or number.
3. Tap a channel to play it; use the player controls (play/pause, fit,
   fullscreen, go live).
4. Star a channel to add it to Favorites.
5. Create playlists: add an M3U link ("Add all" or "Pick channels") or pick
   channels from any M3U URL, then toggle the playlist on/off.

## Notes

- No build step, no npm. The only runtime dependencies are the CDN-hosted
  assets listed under [Requirements](#requirements).
- Playlists are persisted in IndexedDB (database `stream`); favorites,
  saved channel index and channel names are kept in `localStorage`.
- A native Android WebView wrapper (label `moncho`, package
  `io.github.abirhosenakram.moncho`) wraps the same UI with a loopback-only
  server; it is maintained separately from this repository.

## License

GPL-3.0 — see [LICENSE](LICENSE).
