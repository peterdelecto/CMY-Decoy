#!/usr/bin/env python3
"""Checks the page in web/ as a browser shows it.

Serves the repo on this machine only, loads web/index.html in headless Chrome and drives
it: the one-screen layout, saving across a reload, picking a step, Play and Stop, and the
sequencer's output on an offline clock. Opens no window and plays no sound.

Usage: python3 tools/check_web_page.py
"""

import functools
import http.server
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading

TOOLS = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(TOOLS)
PAGE = "/tools/check_web_page.html"

CHROMES = [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "google-chrome",
    "chromium",
]

# The audio clock only runs in real time, so the checks do too. This is the longest they may take.
LIMIT_S = 240

finished = threading.Event()


class Files(http.server.SimpleHTTPRequestHandler):
    """The repo's files, and two addresses the check page uses to hold the browser until it is done."""

    def do_GET(self):
        if self.path == "/hold":
            finished.wait(LIMIT_S)
        elif self.path == "/done":
            finished.set()
        else:
            return super().do_GET()
        self.send_response(200)
        self.send_header("Content-Type", "text/javascript")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def log_message(self, *args):
        pass


def chrome():
    for path in CHROMES:
        found = path if os.path.isfile(path) else shutil.which(path)
        if found:
            return found
    sys.exit("No Chrome or Chromium found. Looked for: " + ", ".join(CHROMES))


def main():
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Files, directory=REPO))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    profile = tempfile.mkdtemp(prefix="cmy-decoy-check-")
    try:
        run = subprocess.run(
            [chrome(), "--headless=new", "--mute-audio", "--hide-scrollbars",
             "--autoplay-policy=no-user-gesture-required", "--user-data-dir=" + profile,
             "--window-size=1800,1100", "--dump-dom", f"http://127.0.0.1:{server.server_port}{PAGE}"],
            capture_output=True, text=True, timeout=LIMIT_S + 60)
    finally:
        finished.set()
        server.shutdown()
        shutil.rmtree(profile, ignore_errors=True)

    found = re.search(r'<pre id="out">(.*?)</pre>', run.stdout, re.S)
    lines = found.group(1).replace("&gt;", ">").replace("&lt;", "<").replace("&amp;", "&").strip().splitlines() if found else []
    for line in lines:
        print(line)
    print()

    failed = [line for line in lines if line.startswith("FAIL")]
    if "<title>done</title>" not in run.stdout:
        print("The checks did not finish.")
        print(run.stderr[-2000:])
        sys.exit(1)
    if failed or not lines:
        print(f"{len(failed)} check(s) FAILED.")
        sys.exit(1)
    print(f"All {len(lines)} checks passed.")


if __name__ == "__main__":
    main()
