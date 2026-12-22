"""Vercel function: reads tracker spreadsheets with the pipeline (pipeline/), for the
"Update data" page on the published site.

It keeps nothing: server/online.ts sends the files in and stores what comes back.

POST JSON in:
  {"uploaded": [{"name": ..., "data": base64}, ...],   the new spreadsheets
   "current":  [{"name": ..., "data": base64}, ...],   the spreadsheets published now
   "corrections": [...],                               figures corrected on the Data issues page
   "rebuild": true}                                    optional: no upload, read the current
                                                       spreadsheets again (after a correction)
JSON out:
  {"uploaded": [...], "kept": [...], "unmatched": [...],  which file is used for which project
   "report": ..., "changes": ..., "dataset": ...}         as written by pipeline/run.py

Or, to make the example spreadsheet for the Update data page (pipeline/example.py):
  in:  {"example": {"projectId": ..., "name": ..., "data": base64}}
  out: {"example": base64}

Test on your own computer:  python api/process.py < request.json
"""
from __future__ import annotations

import base64
import contextlib
import fnmatch
import io
import json
import sys
import tempfile
import tomllib
from http.server import BaseHTTPRequestHandler
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "pipeline"))

import run  # noqa: E402  (pipeline/run.py)
from example import make_example  # noqa: E402  (pipeline/example.py)


EXAMPLE_REFUSED = "This is the example file: its numbers are made up. Press “Download” on the Update data page to get the real spreadsheet, fill that in, and upload it."  # same wording as server/manual.ts


def matches(pattern: str, name: str) -> bool:
    return fnmatch.fnmatch(name.lower(), pattern.lower())


def is_tracker(name: str) -> bool:
    return name.lower().endswith(".xlsx") and not name.startswith("~$")


def example(req: dict) -> dict:
    with tempfile.TemporaryDirectory() as tmp:
        src, dst = Path(tmp) / Path(str(req.get("name") or "tracker.xlsx")).name, Path(tmp) / "example.xlsx"
        src.write_bytes(base64.b64decode(req["data"]))
        with contextlib.redirect_stdout(io.StringIO()):
            make_example(str(req["projectId"]), src, dst)
        return {"example": base64.b64encode(dst.read_bytes()).decode("ascii")}


def process(payload: dict) -> dict:
    if payload.get("example"):
        return example(payload["example"])
    projects = tomllib.loads((ROOT / "pipeline/config/projects.toml").read_text("utf-8"))["project"]
    project_for = lambda name: next((p for p in projects if matches(p["file"], name)), None)

    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)
        new, cur = tmp / "new", tmp / "current"
        new.mkdir()
        cur.mkdir()

        uploaded, unmatched = [], []
        for f in payload.get("uploaded", []):
            name = Path(str(f.get("name", ""))).name
            p = project_for(name)
            if not is_tracker(name):
                unmatched.append({"file": name, "reason": "Not an Excel workbook (.xlsx)."})
            elif name.lower().startswith("example"):
                unmatched.append({"file": name, "reason": EXAMPLE_REFUSED})
            elif not p:
                unmatched.append({"file": name, "reason": "The file name doesn't match any project."})
            elif any(u["projectId"] == p["id"] for u in uploaded):
                unmatched.append({"file": name, "reason": f"Another file for {p['name']} was already added. Upload one file per project."})
            else:
                (new / name).write_bytes(base64.b64decode(f["data"]))
                uploaded.append({"project": p["name"], "projectId": p["id"], "file": name})

        kept = []
        for f in payload.get("current", []):
            name = Path(str(f.get("name", ""))).name
            p = project_for(name)
            if not p:
                continue
            (cur / name).write_bytes(base64.b64decode(f["data"]))
            if not any(u["projectId"] == p["id"] for u in uploaded):
                (new / name).write_bytes((cur / name).read_bytes())
                kept.append({"project": p["name"], "projectId": p["id"], "file": name})

        result = {"uploaded": uploaded, "kept": kept, "unmatched": unmatched, "report": None, "changes": None, "dataset": None}
        rebuild = bool(payload.get("rebuild"))
        if not uploaded and not (rebuild and kept):
            return result

        corrections = tmp / "corrections.json"
        corrections.write_text(json.dumps({"corrections": payload.get("corrections") or []}), "utf-8")
        fixes = ["--corrections", str(corrections)]
        log = io.StringIO()
        with contextlib.redirect_stdout(log):
            compare = []
            if any(cur.iterdir()) and not rebuild:
                run.main(["--folder", str(cur), "--out", str(tmp / "out-current"), *fixes])
                compare = ["--compare", str(tmp / "out-current" / "tidy.csv")]
            run.main(["--folder", str(new), "--out", str(tmp / "out"), *compare, *fixes])
        out = tmp / "out"
        for key, file in (("report", "report.json"), ("changes", "changes.json"), ("dataset", "dataset.json")):
            if (out / file).exists():
                result[key] = json.loads((out / file).read_text("utf-8"))
        if result["report"]:
            result["report"]["folder"] = "upload"
        return result


class handler(BaseHTTPRequestHandler):
    def do_POST(self):
        try:
            payload = json.loads(self.rfile.read(int(self.headers.get("Content-Length") or 0)) or b"{}")
            status, body = 200, process(payload)
        except Exception as e:  # sent back so the page can show it
            status, body = 500, {"error": f"The spreadsheets couldn't be read: {e}"}
        data = json.dumps(body, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    print(json.dumps(process(json.load(sys.stdin)), ensure_ascii=False))
