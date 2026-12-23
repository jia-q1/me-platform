"""Reads a simple quarterly tab: one row per indicator, results by quarter.

Used for PAPP-Gaza Debris Removal, whose results are on the "PAPP_DM" tab of the REVIVE 1
tracker (owner, 23 Dec 2026). The tab looks like this:

    Indicator                         Baseline  Target 2026  Progress Q1 2026  ...  Q4 2026  TOTAL  % Progress
    Direct beneficiaries (TOTAL)      0         0            0                      0        =SUM   =H/C
    Direct beneficiaries (Male)       ...
    Indirect beneficiaries (TOTAL)    ...
    Tonnes of debris safely cleared   0         228000       0                      ...

- "(TOTAL)", "(Male)", "(Female)", "(Youth)" rows are one indicator with its breakdown.
- "Direct X" and "Indirect X" rows are one indicator with direct and indirect figures.
- A quarter's result is placed on the quarter's last month (Q2 2026 -> 2026-06), so the
  rest of the platform, which works by month, can use it.
- The TOTAL and % Progress columns are worked out by the sheet and aren't used.

The rows come out in the same shape as reader.read_tracker's, for one country, under one
output. Project indicators get made-up codes ("1*"), like the other trackers' uncoded rows.
"""
from __future__ import annotations

import re
from datetime import date
from pathlib import Path

import openpyxl

from cleaning import Countries, tidy_text
from reader import EXAMPLE_TAB, Issue

QUARTER = re.compile(r"\bq([1-4])\s*(\d{4})\b", re.I)
TARGET = re.compile(r"^target\b", re.I)
GROUP = re.compile(r"\s*\((total|male|female|youth)\)\s*$", re.I)
SPLIT = re.compile(r"^(direct|indirect)\s+", re.I)
# "1.000,000" or "1,000,000" typed as text.
TEXT_NUMBER = re.compile(r"^\d{1,3}([.,\s]\d{3})+$")


def read_quarterly(path, project: dict, countries: Countries, today: date):
    """Returns (rows, issues, months), like reader.read_tracker."""
    name, sheet = project["name"], project["sheet"]
    rows: list[dict] = []
    issues: list[Issue] = []
    months: list[str] = []

    def issue(level, cell, message):
        issues.append(Issue(level, name, f"{sheet}!{cell}" if cell else sheet, message))

    wb = openpyxl.load_workbook(path, data_only=True)
    if EXAMPLE_TAB in wb.sheetnames:
        issue("error", None, "This is the example file: its numbers are made up. Press “Download” on the "
                             "Update data page to get the real spreadsheet, fill that in, and upload it.")
        return rows, issues, months
    plain = lambda t: tidy_text(t.replace("_", " ")).lower()
    found = [t for t in wb.sheetnames if plain(t) == plain(sheet)]
    if len(found) != 1:
        tabs = ", ".join(f"“{t}”" for t in wb.sheetnames)
        issue("error", None, f"This file has no “{sheet}” tab for {name}. Tabs in the file: {tabs}.")
        return rows, issues, months
    ws = wb[found[0]]

    country, _, rest = countries.match_prefix(project["country"])
    if not country or rest.strip():
        issue("error", None, f"The country “{project['country']}” isn't in pipeline/config/countries.toml.")
        return rows, issues, months

    # ---- Columns, from the header row ----
    baseline_col = target_col = None
    quarter_cols: list[tuple[str, int]] = []  # (YYYY-MM of the quarter's last month, column)
    for c in range(1, ws.max_column + 1):
        h = tidy_text(ws.cell(1, c).value or "")
        q = QUARTER.search(h)
        if h.lower().startswith("baseline"):
            baseline_col = c
        elif TARGET.match(h):
            target_col = c
        elif q:
            quarter_cols.append((f"{q.group(2)}-{int(q.group(1)) * 3:02d}", c))
    if not quarter_cols or target_col is None:
        issue("error", "A1", "Couldn't find the Target and “Progress Q1 2026”… columns in the first row.")
        return rows, issues, months
    years = sorted({m[:4] for m, _ in quarter_cols})
    months = [f"{y}-{m:02d}" for y in years for m in range(1, 13)]

    def number(cell, what):
        v = ws[cell].value
        if v is None or v == "":
            return None, None
        if isinstance(v, bool):
            return None, None
        if isinstance(v, (int, float)):
            return float(v), None
        text = tidy_text(str(v))
        if TEXT_NUMBER.match(text):
            n = float(re.sub(r"[.,\s]", "", text))
            issue("warning", cell, f"The {what} is typed as text, “{text}”. The platform reads it as {n:,.0f}. "
                                   "Retype it as a number in the spreadsheet.")
            return n, None
        if text.lower() in ("tbd", "n/a", "na", "-", "–"):
            return None, None
        if text.lower() in ("yes", "no"):
            return None, text.lower()
        issue("warning", cell, f"The {what} “{text}” isn't a number, so it isn't used.")
        return None, None

    # ---- Indicators: group the rows by name, then by direct/indirect and breakdown ----
    order: list[str] = []
    parts: dict[str, list[tuple[int, str, str, str]]] = {}  # key -> [(row, split, breakdown, title)]
    for r in range(2, ws.max_row + 1):
        label = tidy_text(ws.cell(r, 1).value or "")
        if not label:
            continue
        g = GROUP.search(label)
        breakdown = g.group(1).lower() if g else "total"
        base = GROUP.sub("", label)
        s = SPLIT.match(base)
        split = s.group(1).lower() if s else "direct"
        base = SPLIT.sub("", base)
        key = base.lower()
        if key not in parts:
            order.append(key)
            parts[key] = []
        parts[key].append((r, split, breakdown, base))

    output = project.get("output", "Results")
    for n, key in enumerate(order, start=1):
        entries = parts[key]
        title = entries[0][3]
        if any(e[1] == "indirect" for e in entries) and not title.lower().startswith("number"):
            title = f"Number of {title[:1].lower()}{title[1:]}"  # "beneficiaries" -> "Number of beneficiaries"
        base = {
            "project": name, "output_no": None, "output": output, "level": "country",
            "indicator_code": f"{n}*", "indicator": title, "country": country, "funding": None,
            "co_indicator_code": None, "co_indicator": title,
        }
        for r, split, breakdown, _ in entries:
            def put(measure, cell, month=None, what="figure"):
                value, text = number(cell, what)
                rows.append({**base, "breakdown": breakdown, "measure": measure, "month": month,
                             "value": value, "text_value": text, "source": f"{sheet}!{cell}"})
            if split == "direct" and baseline_col:
                put("baseline", ws.cell(r, baseline_col).coordinate, what="baseline")
            put(f"target_{split}", ws.cell(r, target_col).coordinate, what="target")
            for month, c in quarter_cols:
                put(split, ws.cell(r, c).coordinate, month, what="result")
    return rows, issues, months
