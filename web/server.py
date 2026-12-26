#!/usr/bin/env python3
"""Local server for Stream. Usage: python server.py [--port 8765] [--lan]"""
import argparse
import json
import os
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit
from urllib.request import Request, urlopen

BASE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_URL = "https://iptv-org.github.io/iptv/index.m3u"
MAX_BYTES = 30 * 1024 * 1024
ATTR = re.compile(r'([\w-]+)="([^"]*)"')


def parse_m3u(text):
    channels, info = [], None
    for line in map(str.strip, text.splitlines()):
        if line.startswith("#EXTINF"):
            attrs = dict(ATTR.findall(line))
            rest = ATTR.sub("", line)  # commas inside attributes must not split the name
            name = rest.split(",", 1)[1].strip() if "," in rest else ""
            info = {"name": name or "Unknown",
                    "logo": attrs.get("tvg-logo", ""),
                    "group": attrs.get("group-title", "")}
        elif line and not line.startswith("#") and info:
            channels.append({**info, "url": line})
            info = None
    return channels


def load_playlist(url):
    if urlsplit(url).scheme not in ("http", "https"):
        raise ValueError("only http/https URLs allowed")
    req = Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urlopen(req, timeout=30) as res:
        data = res.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise ValueError("playlist too large")
    return parse_m3u(data.decode("utf-8-sig", errors="replace"))


class Handler(BaseHTTPRequestHandler):
    def send(self, code, ctype, body):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        parts = urlsplit(self.path)
        if parts.path in ("/", "/index.html"):
            # read on every request: edit the file, refresh the browser
            with open(os.path.join(BASE, "index.html"), "rb") as f:
                self.send(200, "text/html; charset=utf-8", f.read())
        elif parts.path == "/api/get-channels":
            url = parse_qs(parts.query).get("url", [DEFAULT_URL])[0]
            try:
                code, payload = 200, {"channels": load_playlist(url)}
            except Exception as e:
                print("playlist error:", e)
                code, payload = 502, {"error": str(e)}
            self.send(code, "application/json; charset=utf-8",
                      json.dumps(payload).encode())
        else:
            self.send(404, "text/plain", b"Not found")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--lan", action="store_true", help="allow other devices on your Wi-Fi")
    args = ap.parse_args()
    host = "0.0.0.0" if args.lan else "127.0.0.1"
    print(f"Stream running: http://localhost:{args.port}  (Ctrl+C to stop)")
    ThreadingHTTPServer((host, args.port), Handler).serve_forever()
