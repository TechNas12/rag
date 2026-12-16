"""Stands in for a model provider in the browser tests. Its one weakness: it can't see pictures."""

import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

KEY = "Bearer browser-test-key-1234"


class Provider(BaseHTTPRequestHandler):
    def reply(self, status: int, body: dict) -> None:
        raw = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def allowed(self) -> bool:
        if self.headers["Authorization"] == KEY:
            return True
        self.reply(401, {"error": {"message": "Unknown key"}})
        return False

    def do_GET(self) -> None:
        if self.allowed():
            names = ["small-chat", "large-chat", "embedder", "listener"]
            self.reply(200, {"data": [{"id": name} for name in names]})

    def do_POST(self) -> None:
        raw = self.rfile.read(int(self.headers["Content-Length"]))
        if not self.allowed():
            return
        if self.path.endswith("/audio/transcriptions"):
            return self.reply(200, {"text": ""})
        body = json.loads(raw)
        if self.path.endswith("/embeddings"):
            return self.reply(200, {"data": [{"embedding": [0.1] * body["dimensions"]}]})
        message: dict = {"content": "ready"}
        if "tools" in body:
            call = {"name": "open_page", "arguments": '{"page": 7}'}
            message = {"content": None, "tool_calls": [{"function": call}]}
        self.reply(200, {"choices": [{"message": message}]})


ThreadingHTTPServer(("0.0.0.0", 9000), Provider).serve_forever()  # noqa: S104
