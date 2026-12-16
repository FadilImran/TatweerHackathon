"""Run Riwaq on a private Wi-Fi network. Only the static app files are served."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from ipaddress import ip_address
from pathlib import Path
import socket
import webbrowser

ROOT = Path(__file__).resolve().parent
PUBLIC = {"tools.css","sw.js","manifest.webmanifest","planning.js","rooms.js","house.js","advice.js","schedule.js","sharing.js","insights.js","bills.js","sunpath.js","advisor.js","connect.js","offline.js","translations.js","index.html", "app.js", "style.css", "thermal.js", "vision.js",
          "capture.js", "locations.js", "tour.css", "oasis.css", "studio.css", "scene.js", "reconstruction.js", "designer.js"}
for folder in ("assets", "vendor"):
    PUBLIC.update(f"{folder}/{file.name}" for file in (ROOT / folder).iterdir()
                  if file.is_file() and not file.is_symlink())


class AppHandler(SimpleHTTPRequestHandler):
    def send_head(self):
        requested = self.path.split("?", 1)[0]
        if requested == "/":
            self.path = "/index.html"
        elif requested.removeprefix("/") not in PUBLIC:
            self.send_error(404)
            return None
        return super().send_head()

    def end_headers(self):
        self.send_header("Referrer-Policy", "no-referrer")
        super().end_headers()


def addresses():
    for address in dict.fromkeys(socket.gethostbyname_ex(socket.gethostname())[2]):
        ip = ip_address(address)
        if ip.is_private and not ip.is_loopback and not ip.is_link_local:
            yield address


if __name__ == "__main__":
    ips = list(addresses()) or ["127.0.0.1"]
    handler = partial(AppHandler, directory=str(ROOT))
    try:
        server = ThreadingHTTPServer(("0.0.0.0", 8765), handler)
    except OSError:
        server = ThreadingHTTPServer(("0.0.0.0", 0), handler)
    with server:
        urls = [f"http://{ip}:{server.server_port}/" for ip in ips]
        print("Riwaq is running. Open a Wi-Fi address on your phone or use Share in the app.")
        for url in urls:
            print(url, flush=True)
        print("Keep this window open while testing. Press Ctrl+C to stop.", flush=True)
        webbrowser.open(urls[0])
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
