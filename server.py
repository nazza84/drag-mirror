"""Local server: only this computer can reach it (or a phone through `adb reverse tcp:8766 tcp:8766`)."""
import functools, http.server, pathlib
PORT = 8766

class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".mjs": "text/javascript", ".js": "text/javascript", ".wasm": "application/wasm"}
    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

if __name__ == "__main__":
    print(f"http://localhost:{PORT}", flush=True)
    http.server.ThreadingHTTPServer(("127.0.0.1", PORT), functools.partial(Handler, directory=str(pathlib.Path(__file__).resolve().parent))).serve_forever()
