"""Local server for testing: python tools/dev.py [port]. Sends no-cache and cross-origin isolation headers,
and saves clips posted by tests/voice.html into tests/recordings/ (git-ignored)."""
import re
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CLIPS = ROOT / 'tests' / 'recordings'


class Handler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Cross-Origin-Opener-Policy', 'same-origin')
        self.send_header('Cross-Origin-Embedder-Policy', 'credentialless')
        super().end_headers()

    def do_PUT(self):
        name = self.path.rsplit('/', 1)[-1]
        size = int(self.headers.get('Content-Length', 0))
        same_page = self.headers.get('Origin') == f'http://{self.headers.get("Host")}'
        if not same_page or not re.fullmatch(r'[\w-]+\.(webm|json)', name) or size > 20_000_000:
            self.send_error(400)
            return
        CLIPS.mkdir(exist_ok=True)
        (CLIPS / name).write_bytes(self.rfile.read(size))
        self.send_response(204)
        self.end_headers()


port = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
ThreadingHTTPServer(('127.0.0.1', port), partial(Handler, directory=ROOT)).serve_forever()
