"""Reads the project trackers and writes the tidy table and a report.

Run from the project folder:   npm run data
Or for one project only:       npm run data -- jsb

Reads:   the newest dated folder in data/raw/ (e.g. data/raw/2026-11-19/),
         or data/raw/ itself if there are no dated folders
Writes:  data/out/tidy.csv       every figure, one per row, with the cell it came from
         data/out/report.md      problems found, for a person to check
         data/out/report.json    the same, for the platform's "Update data" page
         data/out/dataset.json   the same data shaped for the app (npm run dev:data)

Options used by the "Update data" page (you don't need them by hand):
  --folder PATH    read the trackers from this folder instead
  --out PATH       write the results to this folder instead of data/out
  --compare PATH   a previous tidy.csv: also write changes.json, listing what changed
  --corrections PATH  figures corrected on the Data issues page (JSON with a "corrections"
                   list). Default: data/manual/manual.json, if it exists.
  --list-projects  print the project settings as JSON
"""
from __future__ import annotations

import argparse
import csv
import json
import re
import sys
import tomllib
from datetime import date, datetime
from pathlib import Path

from build import build
from checks import run_checks
from cleaning import Countries
from quarterly import read_quarterly
from reader import COLUMNS, read_tracker

ROOT = Path(__file__).resolve().parent.parent
CONFIG = ROOT / "pipeline" / "config"
RAW = ROOT / "data" / "raw"
OUT = ROOT / "data" / "out"
MANUAL = ROOT / "data" / "manual" / "manual.json"


def load_corrections(path: Path | None) -> list[dict]:
    if not path or not path.exists():
        return []
    data = json.loads(path.read_text("utf-8"))
    return data.get("corrections", []) if isinstance(data, dict) else data


def same(a, b) -> bool:
    if a is None or b is None:
        return a is b
    return abs(float(a) - float(b)) < 1e-9


def apply_corrections(rows: list[dict], corrections: list[dict]) -> list[dict]:
    """Figures corrected on the Data issues page. A correction is used only while the
    spreadsheet still has the value it corrected ("was"): once the country office changes
    that cell, the spreadsheet wins again. Returns each correction's status for the report."""
    by_source = {(r["project"], r["source"]): r for r in rows if r["source"]}
    status = []
    for c in corrections:
        row = by_source.get((c.get("project"), c.get("cell")))
        now = row["value"] if row else None
        applied = bool(row) and same(now, c.get("was"))
        if applied:
            row["value"] = c["value"]
            # Carried into the dataset (build.py), so the indicator card can say so.
            where = row["funding"] or row["country"] or "Project"
            row["corrected"] = {"label": f"{where}: {figure(row)['label']}", "was": now, "value": c["value"], "reason": c.get("reason") or ""}
        status.append({"id": c.get("id"), "applied": applied, "found": bool(row), "now": now})
    return status


def pick_raw_folder() -> Path:
    dated = sorted(p for p in RAW.iterdir() if p.is_dir() and any(p.glob("*.xlsx")))
    return dated[-1] if dated else RAW


def show(path: Path) -> str:
    try:
        return path.resolve().relative_to(ROOT).as_posix()
    except ValueError:
        return str(path)


def main(argv: list[str]) -> int:
    if hasattr(sys.stdout, "reconfigure"):  # not when api/process.py captures the output
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    ap = argparse.ArgumentParser(description="Read the project trackers.")
    ap.add_argument("projects", nargs="*", help="project ids to read (default: all)")
    ap.add_argument("--folder", type=Path)
    ap.add_argument("--out", type=Path, default=OUT)
    ap.add_argument("--compare", type=Path)
    ap.add_argument("--corrections", type=Path, default=MANUAL)
    ap.add_argument("--list-projects", action="store_true", help="print the project settings as JSON and stop")
    args = ap.parse_args(argv)

    projects = tomllib.loads((CONFIG / "projects.toml").read_text("utf-8"))["project"]
    if args.list_projects:
        print(json.dumps([{"id": p["id"], "name": p["name"], "file": p["file"]} for p in projects]))
        return 0
    countries_cfg = tomllib.loads((CONFIG / "countries.toml").read_text("utf-8"))
    countries = Countries(countries_cfg)
    if args.projects:
        projects = [p for p in projects if p["id"] in args.projects]
    corrections = tomllib.loads((CONFIG / "corrections.toml").read_text("utf-8"))
    for p in projects:
        p["label_fixes"] = {c["cell"]: c for c in corrections.get("label", []) if c["project"] == p["id"]}
    accepted = {(p["name"], a["cell"]) for a in corrections.get("accepted", []) for p in projects if p["id"] == a["project"]}
    folder = args.folder or pick_raw_folder()
    out = args.out
    today = date.today()
    print(f"Reading from {show(folder)}")

    rows, issues, months, files = [], [], {}, []
    for p in projects:
        matches = [f for f in folder.glob(p["file"]) if not f.name.startswith("~$")]
        if len(matches) != 1:
            msg = f"expected 1 file matching {p['file']!r}, found {len(matches)}. Skipped."
            print(f"  {p['name']}: {msg}")
            files.append({"project": p["name"], "projectId": p["id"], "file": None, "figures": 0, "message": msg})
            continue
        reader = read_quarterly if p.get("format") == "quarterly" else read_tracker
        p_rows, p_issues, months[p["name"]] = reader(matches[0], p, countries, today)
        rows += p_rows
        issues += p_issues
        files.append({
            "project": p["name"],
            "projectId": p["id"],
            "file": matches[0].name,
            "modified": datetime.fromtimestamp(matches[0].stat().st_mtime).isoformat(timespec="minutes"),
            "figures": len(p_rows),
            "message": None,
        })
        print(f"  {p['name']}: {len(p_rows)} figures read from {matches[0].name}")

    corrections = apply_corrections(rows, load_corrections(args.corrections))
    issues += run_checks(rows, {p["name"] for p in projects if p.get("totals") == "recalculate"})
    # Warnings someone has already looked at (config/corrections.toml).
    issues = [i for i in issues if (i.project, i.where.split("!")[-1]) not in accepted]

    out.mkdir(parents=True, exist_ok=True)
    # utf-8-sig so Excel shows accented characters correctly.
    with open(out / "tidy.csv", "w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=COLUMNS, extrasaction="ignore")
        w.writeheader()
        w.writerows(rows)
    write_report(issues, folder, today, out)

    errors = sum(i.level == "error" for i in issues)
    warnings = len(issues) - errors
    index = RowIndex(rows)
    (out / "report.json").write_text(json.dumps({
        "generatedAt": datetime.now().isoformat(timespec="seconds"),
        "folder": show(folder),
        "files": files,
        "errors": errors,
        "warnings": warnings,
        "issues": [describe(i, index) for i in issues],
        "corrections": corrections,
    }, ensure_ascii=False, indent=1), encoding="utf-8")

    if args.compare:
        write_changes(args.compare, rows, out)

    dataset = build(rows, projects, countries_cfg, months, today)
    (out / "dataset.json").write_text(json.dumps(dataset, ensure_ascii=False, indent=1), encoding="utf-8")

    print(f"\n{errors} errors, {warnings} warnings. Details: {show(out / 'report.md')}")
    print(f"Tidy table: {show(out / 'tidy.csv')}")
    print(f"For the app: {show(out / 'dataset.json')}  (view it with: npm run dev:data)")
    return 1 if errors else 0


CELL_ROW = re.compile(r"![A-Z]+(\d+)$")


MEASURE_LABEL = {"target_direct": "target (direct)", "target_indirect": "target (indirect)",
                 "direct": "result (direct)", "indirect": "result (indirect)", "baseline": "baseline"}
BREAKDOWN_LABEL = {"total": "Total", "female": "Female", "male": "Male", "youth": "Youth"}


class RowIndex:
    """Tidy rows found by spreadsheet row, by cell, and by indicator."""

    def __init__(self, rows: list[dict]):
        self.by_row, self.by_cell, self.by_indicator = {}, {}, {}
        for r in rows:
            m = CELL_ROW.search(r["source"] or "")
            if not m:
                continue
            self.by_row.setdefault((r["project"], m.group(1)), r)
            self.by_cell[(r["project"], r["source"])] = r
            self.by_indicator.setdefault(indicator_key(r) + (r["measure"], r["month"]), []).append(r)


def indicator_key(r: dict) -> tuple:
    return (r["project"], r["output"], r["indicator_code"], r["country"], r["funding"], r["co_indicator_code"])


def figure(r: dict) -> dict:
    label = f"{BREAKDOWN_LABEL.get(r['breakdown'], r['breakdown'])} {MEASURE_LABEL.get(r['measure'], r['measure'])}"
    if r["month"]:
        label += f", {r['month']}"
    if r["funding"]:
        label += f" ({r['funding']})"
    return {"cell": r["source"], "label": label, "value": r["value"]}


def describe(issue, index: RowIndex) -> dict:
    """An issue for report.json, with the country and indicator of the spreadsheet row it
    points to, so the Data issues page can say who needs to fix what, and the figures
    that can be corrected on the page (`figures`): the figure the issue points to, and for
    a target its female/male/total siblings, since any of them may be the wrong one."""
    d = {"level": issue.level, "project": issue.project, "where": issue.where, "message": issue.message,
         "country": None, "indicator": None, "figures": []}
    m = CELL_ROW.search(issue.where)
    if not m:
        return d
    row = index.by_row.get((issue.project, m.group(1)))
    if row:
        d["country"] = row["country"] or None
        code = row["co_indicator_code"] or row["indicator_code"]
        title = row["co_indicator"] or row["indicator"]
        d["indicator"] = " ".join(x for x in (code, title) if x) or None
    cell = index.by_cell.get((issue.project, issue.where))
    if cell and cell["value"] is not None:
        group = index.by_indicator.get(indicator_key(cell) + (cell["measure"], cell["month"]), [cell])
        related = [r for r in group if r["breakdown"] in ("total", "female", "male") and r["value"] is not None]
        if cell["measure"].startswith("target") and cell["breakdown"] in ("total", "female", "male"):
            d["figures"] = [figure(r) for r in sorted(related, key=lambda r: ("total", "female", "male").index(r["breakdown"]))]
        else:
            d["figures"] = [figure(cell)]
    return d


def write_report(issues, folder: Path, today: date, out: Path) -> None:
    lines = [
        f"# Data report, {today.isoformat()}",
        "",
        f"Read from `{show(folder)}`.",
        "",
        "**Errors** are cells that could not be read. **Warnings** are figures that look wrong "
        "and need a person to check them. The location is the sheet and cell in the Excel file.",
        "",
    ]
    for project in sorted({i.project for i in issues}):
        lines += [f"## {project}", "", "| | Where | Problem |", "|---|---|---|"]
        for i in sorted((i for i in issues if i.project == project), key=lambda i: (i.level != "error", i.where)):
            lines.append(f"| {i.level} | {i.where} | {i.message.replace('|', '/')} |")
        lines.append("")
    if not issues:
        lines.append("No problems found.")
    (out / "report.md").write_text("\n".join(lines), encoding="utf-8")


# What identifies one figure, so two runs can be compared (everything except the value and cell).
KEY = ["project", "output", "level", "indicator_code", "country", "funding",
       "co_indicator_code", "co_indicator", "breakdown", "measure", "month"]
MEASURES = {"baseline": "Baseline", "target_direct": "Target (direct)", "target_indirect": "Target (indirect)",
            "direct": "Direct", "indirect": "Indirect"}


def write_changes(previous: Path, rows: list[dict], out: Path, limit: int = 500) -> None:
    """changes.json: every figure that is new, gone or different compared with the previous tidy.csv."""
    def key(r):
        return tuple(str(r.get(k) or "") for k in KEY)

    def value(r):
        v = r.get("text_value") or r.get("value")
        if v in (None, ""):
            return None
        try:
            f = float(v)
            return int(f) if f.is_integer() else round(f, 4)
        except (TypeError, ValueError):
            return str(v)

    before = {}
    if previous.exists():
        with open(previous, encoding="utf-8-sig", newline="") as f:
            before = {key(r): r for r in csv.DictReader(f)}
    after = {key(r): r for r in rows}

    items, summary = [], {}
    for k in list(after) + [k for k in before if k not in after]:
        old, new = before.get(k), after.get(k)
        vo, vn = (value(old) if old else None), (value(new) if new else None)
        if vo == vn:
            continue
        r = new or old
        kind = "added" if old is None or vo is None else "removed" if new is None or vn is None else "changed"
        s = summary.setdefault(r["project"], {"added": 0, "changed": 0, "removed": 0})
        s[kind] += 1
        items.append({
            "kind": kind,
            "project": r["project"],
            "country": r["country"] or None,
            "funding": r["funding"] or None,
            "indicator": " ".join(x for x in (r["co_indicator_code"] or r["indicator_code"], r["co_indicator"] or r["indicator"]) if x),
            "breakdown": r["breakdown"],
            "measure": MEASURES.get(r["measure"], r["measure"]),
            "month": r["month"] or None,
            "before": vo,
            "after": vn,
            "source": (new or old)["source"],
        })
    (out / "changes.json").write_text(json.dumps({
        "comparedWith": bool(before),
        "summary": summary,
        "total": len(items),
        "items": items[:limit],
    }, ensure_ascii=False, indent=1), encoding="utf-8")


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
