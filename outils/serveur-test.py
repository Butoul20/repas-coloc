#!/usr/bin/env python3
"""Serveur d'essai : sert l'appli et imite l'API GitHub contents (fichiers dans un dossier temporaire).
Usage : python3 outils/serveur-test.py <dossier-etat> [port]   puis http://localhost:8765/#cle=test"""
import base64, hashlib, http.server, json, pathlib, sys, urllib.parse

ETAT = pathlib.Path(sys.argv[1]); ETAT.mkdir(parents=True, exist_ok=True)
RACINE = pathlib.Path(__file__).resolve().parent.parent
PORT = int(sys.argv[2]) if len(sys.argv) > 2 else 8765
sha = lambda b: hashlib.sha1(b).hexdigest()

class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=str(RACINE), **k)
    def _json(self, code, obj):
        b = json.dumps(obj).encode(); self.send_response(code)
        self.send_header("Content-Type", "application/json"); self.send_header("Content-Length", len(b)); self.end_headers(); self.wfile.write(b)
    def _chemin(self, prefixe):
        return ETAT / urllib.parse.unquote(urllib.parse.urlparse(self.path).path[len(prefixe):])
    def do_GET(self):
        if self.path.startswith("/api/contents/"):
            f = self._chemin("/api/contents/")
            if not f.exists(): return self._json(404, {})
            b = f.read_bytes(); return self._json(200, {"sha": sha(b), "content": base64.b64encode(b).decode()})
        if self.path.startswith("/api/brut/"):
            f = self._chemin("/api/brut/")
            if not f.exists(): return self._json(404, {})
            b = f.read_bytes(); self.send_response(200); self.send_header("Content-Type", "image/jpeg"); self.end_headers(); return self.wfile.write(b)
        return super().do_GET()
    def do_PUT(self):
        f = self._chemin("/api/contents/")
        corps = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        if f.exists() and corps.get("sha") != sha(f.read_bytes()): return self._json(409, {})
        f.parent.mkdir(parents=True, exist_ok=True); b = base64.b64decode(corps["content"]); f.write_bytes(b)
        print("COMMIT:", corps["message"], flush=True)
        return self._json(200, {"content": {"sha": sha(b)}})

http.server.ThreadingHTTPServer(("127.0.0.1", PORT), H).serve_forever()
