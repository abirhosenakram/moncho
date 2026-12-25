<div align="center">

<img src="assets/logo.png" alt="moncho logo" width="140">

# moncho

**A fast, mobile-first web player for IPTV (M3U) playlists with HLS support**

<a href="https://github.com/abirhosenakram/moncho/releases/latest">
  <img src="https://img.shields.io/badge/Get_the_APK-C93029?style=for-the-badge&logo=android&logoColor=white" alt="Get the APK" height="48">
</a>

![License](https://img.shields.io/badge/license-GPL--3.0-blue?style=for-the-badge)
![Python](https://img.shields.io/badge/python-3-3776AB?style=for-the-badge&logo=python&logoColor=white)
![HLS](https://img.shields.io/badge/HLS-hls.js-ff6f00?style=for-the-badge)
![Build](https://img.shields.io/badge/build-zero-success?style=for-the-badge)

[Features](#-features) • [Quick Start](#-quick-start) • [How It Works](#-how-it-works) • [API](#-api)

</div>

---

## ✨ Features

| | |
|---|---|
| 📡 **Channel browser**<br>Logos, numbers and smooth scrolling for long lists | 🔍 **Instant search**<br>Find channels by name or number |
| 🗂️ **Categories**<br>News, Sports, Movies, Music, Kids, Bangla, Hindi and more | ❤️ **Favorites**<br>Star the channels you love |
| 📋 **Playlists**<br>Create, rename, reorder, toggle and delete | 🎯 **Channel picker**<br>Pick channels from any M3U by country and category |
| ▶️ **HLS playback**<br>Low-latency mode, go live, HD badge, fullscreen | 📱 **Mobile-first**<br>Dark theme, safe-area support, screen wake lock |

## 🚀 Quick Start

```bash
git clone https://github.com/abirhosenakram/moncho.git
cd moncho
python3 server.py
```

Then open **<http://localhost:8765>** 🎉

| Option | Description |
|---|---|
| `--port <n>` | Change the port (default `8765`) |
| `--lan` | Allow other devices on your Wi-Fi to connect |

> [!WARNING]
> Use `--lan` only on a trusted network. Other devices can use the server to fetch URLs.

> [!NOTE]
> Needs only Python 3 and a modern browser. Internet access is required for Google Fonts, Font Awesome and hls.js.

## 🎮 Usage

1. **Add a playlist:** use the default [iptv-org](https://iptv-org.github.io/iptv/index.m3u) feed or your own M3U link.
2. **Browse:** switch tabs or search.
3. **Watch:** tap any channel.
4. **Save:** ❤️ your favorites or build your own playlists.

## ⚙️ How It Works

```mermaid
flowchart LR
    A["📱 Browser<br/>index.html"] -->|"playlist request"| B["🐍 server.py"]
    B -->|"fetch M3U"| C["🌐 M3U source"]
    C --> B
    B -->|"JSON channels"| A
    A -->|"play stream"| D["📺 Stream server"]
```

Playlists are saved in IndexedDB, and favorites in `localStorage`.

## 🔌 API

```http
GET /api/get-channels              # default playlist
GET /api/get-channels?url=<m3u>    # any M3U playlist
```

```json
{
  "channels": [
    { "name": "CNN News", "logo": "https://…", "group": "General", "url": "https://…" }
  ]
}
```

Only `http`/`https` URLs up to **30 MiB** are accepted. Failures return HTTP `502` with `{"error": "..."}`.

---

<div align="center">

📄 Licensed under [GPL-3.0](LICENSE)

⭐ **If you like moncho, give it a star!**

</div>
