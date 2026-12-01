"""Serves web/site/ on localhost with the headers from site/_headers, the way Cloudflare Pages
does, so the screen test also catches anything the Content-Security-Policy would block.

Run: python serve.py [port]   (default 8765)
"""
import functools
import http.server
import sys
from pathlib import Path

SITE = Path(__file__).resolve().parent.parent / "site"


def read_headers():
    rules, current = [], None
    for line in (SITE / "_headers").read_text().splitlines():
        if not line.strip():
            continue
        if not line.startswith((" ", "\t")):
            current = (line.strip(), [])
            rules.append(current)
        else:
            name, value = line.strip().split(":", 1)
            current[1].append((name.strip(), value.strip()))
    return rules


RULES = read_headers()


class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        path = self.path.split("?")[0]
        for pattern, headers in RULES:
            if pattern == "/*" or pattern == path:
                for name, value in headers:
                    self.send_header(name, value)
        super().end_headers()

    def log_message(self, *args):
        pass


Handler.extensions_map[".webmanifest"] = "application/manifest+json"
port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
http.server.ThreadingHTTPServer(("127.0.0.1", port), functools.partial(Handler, directory=str(SITE))).serve_forever()
