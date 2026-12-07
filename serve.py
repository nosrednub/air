"""Local dev server for the "Play the …" pages.

Same as `python3 -m http.server`, but tells the browser not to cache, so edits to the shared files
(css/app.css, js/*.js) show up on a normal reload instead of needing a hard refresh.

    python3 serve.py            # http://localhost:8765
    python3 serve.py 9000       # another port
"""
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


class NoCacheHandler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store, must-revalidate")
        super().end_headers()


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
    root = Path(__file__).resolve().parent
    handler = partial(NoCacheHandler, directory=str(root))
    with ThreadingHTTPServer(("127.0.0.1", port), handler) as httpd:
        print(f"Serving {root} at http://localhost:{port}/ (no-cache)")
        httpd.serve_forever()


if __name__ == "__main__":
    main()
