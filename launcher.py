import functools
import http.server
import json
import os
import socket
import socketserver
import sys
import tempfile
import threading
import time
import urllib.request
import webbrowser
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from import_pdf import parse_pdf


APP_NAME = "通用刷题题库"
DEFAULT_PORT = 8765
MAX_PORT = 8795


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        return

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def do_POST(self):
        parsed = urlparse(self.path)
        if parsed.path != "/api/import-pdf":
            self.send_error(404, "Not found")
            return

        try:
            query = parse_qs(parsed.query)
            source = (query.get("source") or [""])[0].strip() or "导入题库"
            length = int(self.headers.get("Content-Length", "0"))
            if length <= 0:
                raise ValueError("没有收到 PDF 文件")
            if length > 80 * 1024 * 1024:
                raise ValueError("PDF 太大，请控制在 80MB 以内")

            data = self.rfile.read(length)
            with tempfile.NamedTemporaryFile(suffix=".pdf", delete=False) as temp:
                temp.write(data)
                temp_path = Path(temp.name)

            try:
                result = parse_pdf(temp_path, source)
            finally:
                try:
                    temp_path.unlink()
                except OSError:
                    pass

            payload = json.dumps(result, ensure_ascii=False).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(payload)))
            self.send_header("Access-Control-Allow-Origin", "*")
            self.end_headers()
            self.wfile.write(payload)
        except Exception as exc:
            payload = json.dumps({"error": str(exc)}, ensure_ascii=False).encode("utf-8")
            self.send_response(400)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(payload)))
            self.send_header("Access-Control-Allow-Origin", "*")
            self.end_headers()
            self.wfile.write(payload)


class ReusableTcpServer(socketserver.TCPServer):
    allow_reuse_address = True


def app_dir() -> Path:
    if getattr(sys, "frozen", False) and hasattr(sys, "_MEIPASS"):
        return Path(sys._MEIPASS)
    return Path(__file__).resolve().parent


def find_port() -> int:
    for port in range(DEFAULT_PORT, MAX_PORT + 1):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            sock.settimeout(0.2)
            if sock.connect_ex(("127.0.0.1", port)) != 0:
                return port
    raise RuntimeError(f"没有可用端口：{DEFAULT_PORT}-{MAX_PORT}")


def main() -> None:
    launch_cwd = Path.cwd()
    root = app_dir()
    index = root / "index.html"
    if not index.exists():
        raise FileNotFoundError(f"找不到 {index}")

    os.chdir(root)
    port = find_port()
    handler = functools.partial(QuietHandler, directory=str(root))
    server = ReusableTcpServer(("127.0.0.1", port), handler)
    url = f"http://127.0.0.1:{port}/index.html"

    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    time.sleep(0.3)

    if "--smoke-test" in sys.argv:
        try:
            with urllib.request.urlopen(url, timeout=5) as response:
                body = response.read(4096).decode("utf-8", errors="ignore")
            if response.status != 200 or 'id="shelfPage"' not in body or "导入 PDF" not in body:
                raise RuntimeError("页面自检失败")
            if "--smoke-pdf" in sys.argv:
                pdf_index = sys.argv.index("--smoke-pdf") + 1
                pdf_arg = Path(sys.argv[pdf_index])
                pdf_path = pdf_arg if pdf_arg.is_absolute() else launch_cwd / pdf_arg
                pdf_path = pdf_path.resolve()
                request = urllib.request.Request(
                    f"http://127.0.0.1:{port}/api/import-pdf?source=smoke",
                    data=pdf_path.read_bytes(),
                    headers={"Content-Type": "application/pdf"},
                    method="POST",
                )
                with urllib.request.urlopen(request, timeout=30) as pdf_response:
                    result = json.loads(pdf_response.read().decode("utf-8"))
                if not result.get("questions"):
                    raise RuntimeError("PDF 导入自检失败")
                print(f"pdf-import ok: {len(result['questions'])}")
            print("smoke-test ok")
        finally:
            server.shutdown()
            server.server_close()
        return

    webbrowser.open(url)

    print(f"{APP_NAME} 已启动")
    print(f"页面地址：{url}")
    print("关闭这个窗口即可退出题库服务。")
    try:
        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        pass
    finally:
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    main()
