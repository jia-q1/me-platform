"""Makes the "example" version of a project's tracker for the Update data page: the same
spreadsheet, with every figure replaced by a made-up number, and a "Read me" tab first
that explains how to fill it in.

The example can't be published by mistake: reader.py refuses a workbook that has the
example's Read me tab (EXAMPLE_TAB).

    python pipeline/example.py <project id> <tracker.xlsx> <example.xlsx>
"""
from __future__ import annotations

import fnmatch
import hashlib
import re
import sys
import tomllib
from datetime import date
from pathlib import Path

import openpyxl
from openpyxl.styles import Alignment, Font, PatternFill

sys.path.insert(0, str(Path(__file__).resolve().parent))

from cleaning import Countries, tidy_text  # noqa: E402
from quarterly import read_quarterly  # noqa: E402
from reader import EXAMPLE_TAB, read_tracker  # noqa: E402

CONFIG = Path(__file__).resolve().parent / "config"

READ_ME = [
    ("EXAMPLE: the targets and results in this file are made up.", "title"),
    ("It shows how a filled-in tracker looks. Don't upload it: the platform refuses this file.", None),
    ("", None),
    ("How to update the data", "head"),
    ("1. On the Update data page, press “Download” for the project. You get the spreadsheet the platform uses now, with today's numbers.", None),
    ("2. Open the “Master Results Tracker” tab. Each country has its own rows, under each indicator.", None),
    ("3. Change the numbers that are wrong, and type the new month's results in that month's column.", None),
    ("    • Results go in the month columns, one number per month (not a running total).", None),
    ("    • Targets go in the target columns: direct and indirect are separate. Never add them together.", None),
    ("    • Female and male go on their own rows under the total.", None),
    ("    • 0 means “nothing achieved this month”. Leave a cell empty if there is no result yet.", None),
    ("4. Don't rename the tabs, move rows or change the labels in column B: the platform finds the figures by these labels.", None),
    ("5. Save it as an Excel workbook (.xlsx), keeping the file name. Not CSV: a CSV rounds the numbers and loses the tabs.", None),
    ("6. Upload it on the Update data page. The platform checks it and lists every change before you press Publish.", None),
    ("", None),
    ("The Total columns are calculated by the spreadsheet. The platform doesn't use them: it adds up the months itself.", None),
]


def fake(value: float, cell: str) -> float:
    """A made-up number of the same size, the same every time for the same cell."""
    if value == 0:
        return 0
    h = int(hashlib.sha256(cell.encode()).hexdigest()[:8], 16) / 0xFFFFFFFF
    new = value * (0.4 + 1.2 * h)
    if abs(value) < 1:  # shares stored as 0.8
        new = round(new, 2)
        return new if new != value else round(value + 0.05 if value < 0.9 else value - 0.05, 2)
    new = max(1, round(new))
    return new if new != value else value + 1  # never keep the real number


# A cell reference inside a formula: MYA!D8, 'PAPP DM'!$D$8, D8, or a range D8:D12.
REF = re.compile(r"(?:(?:'([^']+)'|([A-Za-z][A-Za-z0-9_.&]*))!)?\$?([A-Z]{1,3})\$?(\d+)(?::\$?([A-Z]{1,3})\$?(\d+))?")


def typed_cells(wb, sheet: str, cell: str, seen: set | None = None) -> set[tuple[str, str]]:
    """The cells where the number shown in `sheet!cell` is typed. The main tab often just
    points to a country tab (=MYA!D8) or adds rows up (=D8+D12), so formulas are followed."""
    seen = set() if seen is None else seen
    if (sheet, cell) in seen or sheet not in wb.sheetnames or len(seen) > 5000:
        return set()
    seen.add((sheet, cell))
    v = wb[sheet][cell].value
    if isinstance(v, (int, float)) and not isinstance(v, bool):
        return {(sheet, cell)}
    if not (isinstance(v, str) and v.startswith("=")):
        return set()
    found = set()
    for m in REF.finditer(v[1:]):
        ws = m.group(1) or m.group(2) or sheet
        if m.group(5):  # a range
            for row in wb[ws][f"{m.group(3)}{m.group(4)}:{m.group(5)}{m.group(6)}"] if ws in wb.sheetnames else []:
                for c in row:
                    found |= typed_cells(wb, ws, c.coordinate, seen)
        else:
            found |= typed_cells(wb, ws, f"{m.group(3)}{m.group(4)}", seen)
    return found


def make_example(project_id: str, src: Path, dst: Path) -> None:
    projects = tomllib.loads((CONFIG / "projects.toml").read_text("utf-8"))["project"]
    project = next(p for p in projects if p["id"] == project_id)
    if project.get("format") == "quarterly":
        # A tab of another project's file: make the example of that whole file.
        project = next(p for p in projects if p.get("format") != "quarterly" and p["file"] == project["file"])
        project_id = project["id"]
    countries = Countries(tomllib.loads((CONFIG / "countries.toml").read_text("utf-8")))
    fixes = tomllib.loads((CONFIG / "corrections.toml").read_text("utf-8")).get("label", [])
    project["label_fixes"] = {c["cell"]: c for c in fixes if c["project"] == project_id}
    rows, issues, _ = read_tracker(src, project, countries, date.today())
    if any(i.level == "error" for i in issues):
        raise ValueError("The current spreadsheet couldn't be read, so no example can be made from it.")

    wb = openpyxl.load_workbook(src)  # keeps formulas and formatting
    sheet = next(t for t in wb.sheetnames if tidy_text(t.replace("_", " ")).lower() == tidy_text(project["sheet"]).lower())
    prefix = f"{project['sheet']}!"
    targets: set[tuple[str, str]] = set()
    for r in rows:
        if r["value"] is not None and (r["source"] or "").startswith(prefix):
            cell = r["source"][len(prefix):]
            found = typed_cells(wb, sheet, cell)
            targets |= found
            if not found and isinstance(r["value"], (int, float)) and r["value"]:
                # Worked out from numbers inside the formula (=(AD18*6)+2100*0.45): replace it.
                wb[sheet][cell].value = fake(float(r["value"]), f"{sheet}!{cell}")
    for ws, cell in targets:
        wb[ws][cell].value = fake(float(wb[ws][cell].value), f"{ws}!{cell}")

    # Other projects read from this file (PAPP-Gaza: a quarterly tab of REVIVE 1).
    for other in projects:
        if other["id"] != project_id and other.get("format") == "quarterly" and fnmatch.fnmatch(src.name.lower(), other["file"].lower()):
            q_rows, _, _ = read_quarterly(src, other, countries, date.today())
            tab = next((t for t in wb.sheetnames if tidy_text(t.replace("_", " ")).lower() == tidy_text(other["sheet"]).lower()), None)
            for r in q_rows:
                cell = (r["source"] or "").split("!")[-1]
                v = wb[tab][cell].value if tab else None
                if isinstance(v, (int, float)) and not isinstance(v, bool) and v:
                    wb[tab][cell].value = fake(float(v), f"{tab}!{cell}")

    readme = wb.create_sheet(EXAMPLE_TAB, 0)
    readme.column_dimensions["A"].width = 130
    for n, (text, style) in enumerate(READ_ME, start=1):
        c = readme.cell(n, 1, text)
        c.alignment = Alignment(wrap_text=True, vertical="top")
        if style == "title":
            c.font = Font(bold=True, size=16, color="FFFFFF")
            c.fill = PatternFill("solid", fgColor="D12800")
        elif style == "head":
            c.font = Font(bold=True, size=13, color="0468B1")
    wb.active = 0
    wb.calculation.fullCalcOnLoad = True  # Excel works the totals out again from the made-up numbers
    wb.save(dst)


if __name__ == "__main__":
    make_example(sys.argv[1], Path(sys.argv[2]), Path(sys.argv[3]))
    print("ok")
