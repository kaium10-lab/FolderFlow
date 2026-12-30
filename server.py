#!/usr/bin/env python3
"""FolderFlow - a clean local file manager & media server (zero dependencies).

Usage (installed package):
    flow [-p PORT] [DIRECTORY]

Usage (direct):
    python3 server.py [-p PORT] [DIRECTORY] [--host 0.0.0.0]

Serves the files inside DIRECTORY (default: current working directory)
through a modern web UI. Supports HTTP Range streaming (so videos seek
instantly) and one-click downloads.
"""

import argparse
import json
import mimetypes
import os
import posixpath
import re
import shutil
import socket
import sys
import time
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

VERSION = "1.0.1"

APP_DIR = Path(__file__).resolve().parent
STATIC_DIR = APP_DIR / "static"

KIND_BY_EXT = {
    # video
    ".mp4": "video", ".mkv": "video", ".webm": "video", ".avi": "video",
    ".mov": "video", ".m4v": "video", ".ogv": "video", ".flv": "video",
    ".wmv": "video", ".ts": "video", ".3gp": "video", ".mpg": "video",
    ".mpeg": "video",
    # image
    ".jpg": "image", ".jpeg": "image", ".png": "image", ".gif": "image",
    ".webp": "image", ".svg": "image", ".bmp": "image", ".avif": "image",
    ".ico": "image", ".tif": "image", ".tiff": "image",
    # audio
    ".mp3": "audio", ".wav": "audio", ".ogg": "audio", ".flac": "audio",
    ".m4a": "audio", ".aac": "audio", ".opus": "audio", ".wma": "audio",
    # documents
    ".pdf": "doc", ".doc": "doc", ".docx": "doc", ".xls": "doc",
    ".xlsx": "doc", ".ppt": "doc", ".pptx": "doc", ".txt": "doc",
    ".md": "doc", ".rtf": "doc", ".odt": "doc", ".csv": "doc",
    ".epub": "doc",
    # archives
    ".zip": "archive", ".rar": "archive", ".7z": "archive", ".tar": "archive",
    ".gz": "archive", ".bz2": "archive", ".xz": "archive", ".iso": "archive",
    # code
    ".py": "code", ".js": "code", ".ts": "code", ".tsx": "code", ".jsx": "code",
    ".html": "code", ".css": "code", ".json": "code", ".sh": "code",
    ".c": "code", ".cpp": "code", ".h": "code", ".java": "code", ".go": "code",
    ".rs": "code", ".php": "code", ".xml": "code", ".yml": "code", ".yaml": "code",
}

MIME_OVERRIDES = {
    ".mkv": "video/x-matroska",
    ".webm": "video/webm",
    ".mp4": "video/mp4",
    ".m4v": "video/mp4",
    ".mov": "video/quicktime",
    ".ogv": "video/ogg",
    ".avi": "video/x-msvideo",
    ".ts": "video/mp2t",
    ".flv": "video/x-flv",
    ".mp3": "audio/mpeg",
    ".m4a": "audio/mp4",
    ".ogg": "audio/ogg",
    ".opus": "audio/ogg",
    ".flac": "audio/flac",
    ".wav": "audio/wav",
    ".svg": "image/svg+xml",
    ".webp": "image/webp",
    ".avif": "image/avif",
    ".md": "text/markdown; charset=utf-8",
    ".txt": "text/plain; charset=utf-8",
    ".json": "application/json; charset=utf-8",
}

CHUNK_SIZE = 256 * 1024
SEARCH_LIMIT = 200
SEARCH_MAX_VISITS = 60000


# --------------------------------------------------------------------------- #
# Helpers
# --------------------------------------------------------------------------- #

def format_size(num):
    if num is None:
        return ""
    value = float(num)
    for unit in ("B", "KB", "MB", "GB", "TB"):
        if value < 1024 or unit == "TB":
            if unit == "B":
                return f"{int(value)} B"
            return f"{value:.1f} {unit}"
        value /= 1024
    return f"{value:.1f} TB"


def kind_for(name, is_dir):
    if is_dir:
        return "folder"
    ext = os.path.splitext(name)[1].lower()
    return KIND_BY_EXT.get(ext, "file")


def guess_type(path):
    ext = os.path.splitext(path)[1].lower()
    if ext in MIME_OVERRIDES:
        return MIME_OVERRIDES[ext]
    ctype, _ = mimetypes.guess_type(path)
    return ctype or "application/octet-stream"


def quote_path(path):
    return "/".join(urllib.parse.quote(part) for part in path.split("/"))


def normalize_url_path(raw):
    """Turn a decoded URL path into a clean posix absolute path ('/a/b')."""
    # Accept Windows-style separators in pasted/manual URLs too.
    raw = raw.replace("\\", "/")
    trailing = raw.endswith("/")
    parts = []
    for part in raw.split("/"):
        if part in ("", "."):
            continue
        if part == "..":
            if parts:
                parts.pop()
            continue
        parts.append(part)
    path = "/" + "/".join(parts)
    if trailing and path != "/":
        path += "/"
    return path


def is_within(root, target):
    """True if target is root or inside it (case-insensitive on Windows)."""
    try:
        target.relative_to(root)
        return True
    except ValueError:
        pass
    if os.name == "nt":
        base = os.path.normcase(str(root)).rstrip("\\/")
        cand = os.path.normcase(str(target))
        return cand == base or cand.startswith(base + os.sep)
    return False


def resolve_safe(root, url_path):
    """Resolve a decoded url path inside root. Returns Path or None."""
    if "\x00" in url_path:
        return None
    rel = normalize_url_path(url_path).lstrip("/")
    try:
        target = (root / rel).resolve()
    except (OSError, RuntimeError):
        return None
    if not is_within(root, target):
        return None
    return target


def entry_for(root, fs_path, name, st, is_dir):
    url_path = posixpath.join(fs_path, name) if fs_path != "/" else "/" + name
    entry = {
        "name": name,
        "path": url_path,
        "isDir": bool(is_dir),
        "kind": kind_for(name, is_dir),
        "ext": "" if is_dir else os.path.splitext(name)[1].lower(),
        "size": None if is_dir else st.st_size,
        "mtime": int(st.st_mtime),
    }
    return entry


def list_directory(root, fs_url_path, show_hidden=False):
    fs_path = resolve_safe(root, fs_url_path)
    if fs_path is None:
        return None, "forbidden"
    if not fs_path.exists():
        return None, "missing"
    if not fs_path.is_dir():
        return None, "notdir"

    entries = []
    try:
        with os.scandir(fs_path) as it:
            for item in it:
                name = item.name
                if name.startswith(".") and not show_hidden:
                    continue
                try:
                    st = item.stat()
                except OSError:
                    continue
                is_dir = item.is_dir()
                is_file = item.is_file()
                if not is_dir and not is_file:
                    continue
                # Never expose symlinks that point outside the shared root.
                if item.is_symlink():
                    try:
                        item.resolve().relative_to(root)
                    except (ValueError, OSError):
                        continue
                entries.append(entry_for(root, fs_url_path, name, st, is_dir))
    except PermissionError:
        return None, "forbidden"
    except OSError:
        return None, "error"

    return entries, None


def walk_search(root, base_url_path, query, limit=SEARCH_LIMIT):
    base = resolve_safe(root, base_url_path)
    if base is None or not base.is_dir():
        return None
    q = query.casefold()
    results = []
    visits = 0
    for dirpath, dirnames, filenames in os.walk(base, followlinks=False):
        dirnames[:] = sorted(
            [d for d in dirnames if not d.startswith(".")],
            key=str.casefold,
        )
        current = Path(dirpath)
        # Drop symlinked directories to avoid loops / escapes.
        dirnames[:] = [d for d in dirnames if not (current / d).is_symlink()]
        for name in dirnames + sorted(filenames, key=str.casefold):
            if name.startswith("."):
                continue
            visits += 1
            if visits > SEARCH_MAX_VISITS:
                return results
            if q not in name.casefold():
                continue
            full = current / name
            try:
                rel = full.relative_to(root)
            except ValueError:
                continue
            try:
                st = full.stat()
            except OSError:
                continue
            is_dir = full.is_dir()
            if full.is_symlink():
                try:
                    full.resolve().relative_to(root)
                except (ValueError, OSError):
                    continue
            url_path = "/" + rel.as_posix()
            entry = entry_for(root, posixpath.dirname(url_path) or "/", name, st, is_dir)
            entry["path"] = url_path
            results.append(entry)
            if len(results) >= limit:
                return results
    return results


def disk_info(root):
    try:
        usage = shutil.disk_usage(root)
        return {
            "total": usage.total,
            "used": usage.used,
            "free": usage.free,
        }
    except OSError:
        return None


def parse_range(header, size):
    """Parse a single byte range. Returns (start, end) or None if unsatisfiable."""
    if not header:
        return None
    header = header.strip()
    if not header.lower().startswith("bytes="):
        return None
    spec = header[6:].split(",", 1)[0].strip()
    m = re.fullmatch(r"(\d*)-(\d*)", spec)
    if not m:
        return None
    first, last = m.groups()
    if first == "" and last == "":
        return None
    if size == 0:
        return None
    if first == "":
        suffix = int(last)
        if suffix <= 0:
            return None
        start = max(size - suffix, 0)
        end = size - 1
    else:
        start = int(first)
        end = int(last) if last else size - 1
        if start >= size:
            return None
        end = min(end, size - 1)
        if start > end:
            return None
    return start, end


# --------------------------------------------------------------------------- #
# HTTP handler
# --------------------------------------------------------------------------- #

class FlowHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = f"FolderFlow/{VERSION}"
    sys_version = ""

    # ----- logging ---------------------------------------------------------
    def log_message(self, fmt, *args):
        pass

    def log_request(self, code="-", size="-"):
        now = time.strftime("%H:%M:%S")
        sys.stderr.write(f"  [{now}] {self.command} {self.path} -> {code}\n")

    # ----- low-level responses --------------------------------------------
    def send_bytes(self, status, body, ctype, extra=None, cache="no-store"):
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", cache)
        if extra:
            for key, value in extra.items():
                self.send_header(key, value)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def send_json(self, obj, status=200):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_bytes(status, body, "application/json; charset=utf-8")

    def send_api_error(self, status, message):
        self.send_json({"error": message}, status=status)

    # ----- routing ---------------------------------------------------------
    def do_GET(self):
        self._handle(head=False)

    def do_HEAD(self):
        self._handle(head=True)

    def _handle(self, head=False):
        try:
            self._route()
        except (BrokenPipeError, ConnectionResetError):
            self.close_connection = True
        except Exception as exc:  # keep the server alive on odd requests
            sys.stderr.write(f"  ! error handling {self.path}: {exc}\n")
            try:
                self.send_api_error(500, "Internal server error")
            except OSError:
                pass
            self.close_connection = True

    def _route(self):
        parsed = urllib.parse.urlsplit(self.path)
        raw_path = parsed.path
        query = urllib.parse.parse_qs(parsed.query)
        root = self.server.root

        if raw_path in ("/", "/index.html"):
            return self.serve_static("index.html", cache="no-cache")
        if raw_path == "/favicon.ico":
            return self.serve_static("favicon.svg", cache="public, max-age=3600")
        if raw_path.startswith("/static/"):
            rel = raw_path[len("/static/"):]
            return self.serve_static(rel)

        if raw_path == "/api/info":
            return self.send_json({
                "app": "FolderFlow",
                "name": root.name or "/",
                "root": str(root),
                "disk": disk_info(root),
                "version": VERSION,
            })

        if raw_path == "/api/list":
            req_path = query.get("path", ["/"])[0]
            show_hidden = query.get("hidden", ["0"])[0] == "1"
            url_path = normalize_url_path(req_path)
            entries, err = list_directory(root, url_path, show_hidden)
            if err == "missing" or err == "notdir":
                return self.send_api_error(404, "Folder not found")
            if err == "forbidden":
                return self.send_api_error(403, "Access denied")
            if err:
                return self.send_api_error(500, "Could not read folder")
            clean = url_path.rstrip("/") or "/"
            parent = None
            if clean != "/":
                parent = posixpath.dirname(clean) or "/"
            return self.send_json({
                "path": clean,
                "parent": parent,
                "entries": entries,
                "disk": disk_info(root),
            })

        if raw_path == "/api/search":
            base = normalize_url_path(query.get("path", ["/"])[0])
            q = query.get("q", [""])[0].strip()
            if not q:
                return self.send_json({"query": q, "path": base, "results": []})
            results = walk_search(root, base, q)
            if results is None:
                return self.send_api_error(404, "Folder not found")
            return self.send_json({"query": q, "path": base.rstrip("/") or "/", "results": results})

        if raw_path.startswith("/api/file/"):
            encoded = raw_path[len("/api/file/"):]
            decoded = urllib.parse.unquote(encoded)
            url_path = normalize_url_path("/" + decoded.lstrip("/"))
            fs_path = resolve_safe(root, url_path)
            if fs_path is None:
                return self.send_api_error(403, "Access denied")
            if fs_path.is_dir():
                return self.send_api_error(404, "Not a file")
            if not fs_path.is_file():
                return self.send_api_error(404, "File not found")
            force_download = query.get("download", ["0"])[0] == "1"
            return self.serve_file(fs_path, force_download)

        # Friendly fallback: send unknown paths to the app shell
        if not raw_path.startswith("/api/"):
            target = "/?path=" + urllib.parse.quote(normalize_url_path(urllib.parse.unquote(raw_path)))
            self.send_response(302)
            self.send_header("Location", target)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        return self.send_api_error(404, "Not found")

    # ----- static assets ---------------------------------------------------
    def serve_static(self, rel, cache="no-cache"):
        rel = urllib.parse.unquote(rel)
        if "\x00" in rel or rel.startswith("/"):
            return self.send_api_error(400, "Bad request")
        try:
            target = (STATIC_DIR / rel).resolve()
        except (OSError, RuntimeError):
            return self.send_api_error(404, "Not found")
        if not is_within(STATIC_DIR, target):
            return self.send_api_error(404, "Not found")
        if not target.is_file():
            return self.send_api_error(404, "Not found")
        data = target.read_bytes()
        ctype = guess_type(str(target))
        if target.suffix == ".html":
            ctype = "text/html; charset=utf-8"
        elif target.suffix == ".css":
            ctype = "text/css; charset=utf-8"
        elif target.suffix == ".js":
            ctype = "text/javascript; charset=utf-8"
        self.send_bytes(200, data, ctype, cache=cache)

    # ----- file streaming --------------------------------------------------
    def serve_file(self, path, force_download=False):
        try:
            st = path.stat()
        except OSError:
            return self.send_api_error(404, "File not found")
        size = st.st_size
        mtime = int(st.st_mtime)
        ctype = guess_type(str(path))
        filename = path.name
        etag = f'"{size:x}-{mtime:x}"'

        range_header = self.headers.get("Range")
        # If client wants to resume/download a full file, ignore partial values
        # only when the header is malformed; valid ranges are honoured.
        byte_range = None
        if range_header:
            byte_range = parse_range(range_header, size)
            if byte_range is None:
                self.send_response(416)
                self.send_header("Content-Range", f"bytes */{size}")
                self.send_header("Accept-Ranges", "bytes")
                self.send_header("Content-Length", "0")
                self.end_headers()
                return
            status = 206
            start, end = byte_range
        else:
            status = 200
            start, end = 0, size - 1

        length = max(0, end - start + 1) if size > 0 else 0

        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(length))
        self.send_header("Last-Modified", self.date_time_string(mtime))
        self.send_header("ETag", etag)
        self.send_header("Cache-Control", "no-cache")
        if status == 206:
            self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        if force_download:
            ascii_name = filename.encode("ascii", "ignore").decode() or "download"
            ascii_name = ascii_name.replace('"', "").replace("\\", "")
            quoted = urllib.parse.quote(filename)
            self.send_header(
                "Content-Disposition",
                f"attachment; filename=\"{ascii_name}\"; filename*=UTF-8''{quoted}",
            )
        self.end_headers()

        if self.command == "HEAD" or length == 0:
            return

        try:
            with open(path, "rb") as fh:
                fh.seek(start)
                remaining = length
                while remaining > 0:
                    chunk = fh.read(min(CHUNK_SIZE, remaining))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    remaining -= len(chunk)
        except (BrokenPipeError, ConnectionResetError, TimeoutError):
            self.close_connection = True


class FlowServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True

    def __init__(self, address, handler, root):
        self.root = root
        super().__init__(address, handler)


# --------------------------------------------------------------------------- #
# Entry point
# --------------------------------------------------------------------------- #

def lan_addresses():
    addrs = set()
    try:
        hostname = socket.gethostname()
        for info in socket.getaddrinfo(hostname, None, socket.AF_INET):
            ip = info[4][0]
            if not ip.startswith("127."):
                addrs.add(ip)
    except OSError:
        pass
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        addrs.add(s.getsockname()[0])
        s.close()
    except OSError:
        pass
    return sorted(addrs)


def main():
    # Windows consoles may use a legacy code page; avoid crashes when the
    # shared folder or a file name contains non-ASCII characters.
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding="utf-8", errors="replace")
        except (AttributeError, ValueError, OSError):
            pass

    parser = argparse.ArgumentParser(
        prog="flow",
        description="FolderFlow - serve any folder as a clean web file manager with video streaming and downloads.",
        epilog="Examples:\n"
               "  flow                 share the current folder on port 8080\n"
               "  flow -p 9000         share the current folder on port 9000\n"
               "  flow ~/Videos -p 81  share ~/Videos on port 81\n",
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    parser.add_argument("directory", nargs="?", default=None,
                        help="folder to share (default: current folder)")
    parser.add_argument("-p", "--port", type=int, default=8080, metavar="PORT",
                        help="port to listen on (default: 8080)")
    parser.add_argument("--host", default="0.0.0.0", metavar="ADDR",
                        help="address to bind (default: 0.0.0.0, all interfaces)")
    parser.add_argument("-V", "--version", action="version", version=f"FolderFlow {VERSION}")
    args = parser.parse_args()

    if not 1 <= args.port <= 65535:
        parser.error("port must be between 1 and 65535")

    root = Path(args.directory).expanduser().resolve() if args.directory else Path.cwd().resolve()
    if not root.is_dir():
        sys.exit(f"error: not a directory: {root}")

    if not (STATIC_DIR / "index.html").is_file():
        sys.exit(f"error: UI assets missing in {STATIC_DIR}")

    try:
        server = FlowServer((args.host, args.port), FlowHandler, root)
    except OSError as exc:
        sys.exit(f"error: cannot listen on {args.host}:{args.port} ({exc.strerror or exc})")

    print()
    print(f"  FolderFlow {VERSION} - Local File Manager")
    print(f"  Sharing : {root}")
    print(f"  Local   : http://localhost:{args.port}/")
    if args.host in ("0.0.0.0", "::", ""):
        for ip in lan_addresses():
            print(f"  Network : http://{ip}:{args.port}/")
    print("  Press Ctrl+C to stop.\n", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n  Stopped.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
