"""Turns the tidy table into data/out/dataset.json, shaped like src/data/types.ts.

The app reads this file when started with `npm run dev:data`. It is real data: it stays
in data/ (gitignored) and is never part of the published site.

What the trackers don't contain is left empty (null), and the app shows "—":
budget, expenditure, funding sources, risks, map sites, people-reached totals.

PROVISIONAL: the "on track" rule (`status_for` below) has not been agreed. It is in
one place so it can be changed easily.
"""
from __future__ import annotations

import re
from datetime import date

PEOPLE = re.compile(
    r"\b(people|individuals?|persons?|beneficiar\w*|women|girls|boys|participants|farmers|survivors|"
    r"victims|returnees|idps|volunteers|staff|officials|leaders|members|graduates|youth)\b",
    re.I,
)
PERCENT = re.compile(r"%|percent|proportion", re.I)
# "Number of people ... (97% women and girls)" is a count, not a percentage.
COUNT_TITLE = re.compile(r"^\s*(number|no\.|#|total|volume|amount)\b", re.I)
GROUPS = {"female": "women", "male": "men", "youth": "youth"}
SEX_AGE = {"total", "female", "male", "youth"}


# ---------------------------------------------------------------------------
# Small helpers
# ---------------------------------------------------------------------------

def add(a, b):
    """Adds two figures where either may be missing (None)."""
    return b if a is None else a if b is None else a + b


def clean(v):
    """Whole numbers as int, others rounded, so the JSON stays readable."""
    if isinstance(v, float):
        return int(v) if v.is_integer() else round(v, 2)
    return v


def split(direct=None, indirect=None):
    return {"direct": clean(direct), "indirect": clean(indirect)}


def slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def unit_for(title: str):
    t = title.lower()
    if re.search(r"\bm2\b|m²|sq\.? ?m|square met", t):
        return "m²"
    if re.search(r"\bm3\b|m³", t):
        return "m³"
    if re.search(r"tonne|metric ton", t):
        return "tonnes"
    if re.search(r"\bkms?\b", t):
        return "km"
    return None


def output_title(output: str) -> str:
    """'Output 1: Rehabilitate Infrastructure' -> 'Rehabilitate Infrastructure'"""
    return re.sub(r"^output\s*\d+\s*[:.\-–]?\s*", "", output, flags=re.I).strip() or output


STATUS_ORDER = ["behind", "on-track"]


def roll_status(statuses):
    """Worst status among those with data; 'no-data' if none have data."""
    for s in STATUS_ORDER:
        if s in statuses:
            return s
    return "no-data"


def roll_validation(values):
    for v in ("missing", "awaiting", "validated"):
        if v in values:
            return v
    return "missing"


# ---------------------------------------------------------------------------
# PROVISIONAL "on track" rule. Not agreed yet: change it here.
# ---------------------------------------------------------------------------

def status_for(ind: dict, share_elapsed: float, finished: bool) -> str:
    """
    - Counts and quantities: on track if achieved (direct) is at least the share of the
      target expected by now. E.g. 5 of 13 months gone -> at least 38% of the target.
    - Percentages: on track once the target percentage is reached; behind if the
      tracker has ended without reaching it.
    - Yes/No: on track once "Yes"; behind if the tracker has ended on "No".
    - No target, or no months gone yet: no data.
    """
    if ind["kind"] == "yes-no":
        achieved = (ind["yesNo"] or {}).get("achieved")
        if achieved == "yes":
            return "on-track"
        return "behind" if finished and achieved == "no" else "no-data"
    target = ind["target"]["direct"]
    achieved = ind["achieved"]["direct"]
    if not target or achieved is None:
        return "no-data"
    if ind["kind"] == "percent":
        if achieved >= target:
            return "on-track"
        return "behind" if finished else "no-data"
    if share_elapsed <= 0:
        return "no-data"
    return "on-track" if achieved >= target * share_elapsed else "behind"


# ---------------------------------------------------------------------------
# Indicators
# ---------------------------------------------------------------------------

def figures(rows: list[dict], title: str) -> dict:
    """Targets, results, breakdowns and months from the tidy rows of one indicator."""
    totals = [r for r in rows if r["breakdown"] == "total"]
    texts = {r["text_value"] for r in rows if r["text_value"]}
    kind = "yes-no" if texts & {"yes", "no"} else "percent" if PERCENT.search(title) and not COUNT_TITLE.match(title) else "number"
    has_groups = any(r["breakdown"] in ("female", "male") for r in rows)
    counts_people = kind == "number" and (has_groups or bool(PEOPLE.search(title)))

    def target(rs, measure):
        return next((r["value"] for r in rs if r["measure"] == measure and r["value"] is not None), None)

    def total_target(rs, measure):
        # Sum over funding tranches (e.g. Sudan + Sudan (El Obeid)).
        out = None
        for funding in dict.fromkeys(r["funding"] for r in rs):
            out = add(out, target([r for r in rs if r["funding"] == funding], measure))
        return out

    def achieved(rs, measure):
        out = None
        for r in rs:
            if r["measure"] == measure and r["month"] and r["value"] is not None:
                out = add(out, r["value"])
        return out

    # Monthly totals.
    months: dict[str, dict] = {}
    for r in totals:
        if r["month"] and r["measure"] in ("direct", "indirect") and r["value"] is not None:
            m = months.setdefault(r["month"], {"month": r["month"], "direct": None, "indirect": None})
            m[r["measure"]] = add(m[r["measure"]], r["value"])
    monthly = [dict(m, direct=clean(m["direct"]), indirect=clean(m["indirect"])) for _, m in sorted(months.items())]

    baseline = target(totals, "baseline")
    t = split(total_target(totals, "target_direct"), total_target(totals, "target_indirect"))
    a = split(achieved(totals, "direct"), achieved(totals, "indirect"))
    yes_no = None

    if kind == "yes-no":
        def text(measure):
            vals = [r["text_value"] for r in totals if r["measure"] == measure and r["text_value"]]
            return vals[-1] if vals else None
        month_texts = [r["text_value"] for r in sorted(totals, key=lambda r: r["month"] or "") if r["month"] and r["text_value"]]
        yes_no = {"baseline": text("baseline"), "target": text("target_direct"), "achieved": month_texts[-1] if month_texts else None}
        t, a, baseline, monthly = split(), split(), None, []
    elif kind == "percent":
        # The trackers store 80% as 0.8. Results are the latest month reported, not a sum.
        pct = lambda v: None if v is None else v * 100 if v <= 1 else v
        latest = [r["value"] for r in sorted(totals, key=lambda r: r["month"] or "") if r["month"] and r["measure"] == "direct" and r["value"]]
        reported = any(r["month"] and r["measure"] == "direct" and r["value"] is not None for r in totals)
        t = split(clean(pct(t["direct"])))
        a = split(clean(pct(latest[-1])) if latest else (0 if reported else None))
        baseline, monthly = clean(pct(baseline)), []

    if not counts_people:
        t["indirect"] = a["indirect"] = None
        for m in monthly:
            m["indirect"] = None

    disaggregation = None
    if counts_people and has_groups:
        disaggregation = {}
        for key, name in GROUPS.items():
            g = [r for r in rows if r["breakdown"] == key]
            disaggregation[name] = {
                "target": split(total_target(g, "target_direct"), total_target(g, "target_indirect")),
                "achieved": split(achieved(g, "direct"), achieved(g, "indirect")),
            }

    breakdown = []
    if kind == "number":
        # Other labelled sub-rows (districts, infrastructure types, girls/boys...).
        for label in dict.fromkeys(r["breakdown"] for r in rows if r["breakdown"] not in SEX_AGE):
            g = [r for r in rows if r["breakdown"] == label]
            breakdown.append({
                "label": label[:1].upper() + label[1:], "group": "other",
                "target": split(total_target(g, "target_direct"), total_target(g, "target_indirect")),
                "achieved": split(achieved(g, "direct"), achieved(g, "indirect")),
            })
        # Additional funding reported on its own rows.
        fundings = list(dict.fromkeys(r["funding"] for r in totals))
        if len(fundings) > 1:
            for f in fundings:
                g = [r for r in totals if r["funding"] == f]
                breakdown.append({
                    "label": f or "Original funding", "group": "funding",
                    "target": split(target(g, "target_direct"), target(g, "target_indirect")),
                    "achieved": split(achieved(g, "direct"), achieved(g, "indirect")),
                })

    has_results = bool(monthly) or (yes_no or {}).get("achieved") is not None or (kind == "percent" and a["direct"] is not None)
    return {
        "kind": kind,
        "unit": unit_for(title) if kind == "number" else None,
        "countsPeople": counts_people,
        "baseline": clean(baseline),
        "target": t,
        "achieved": a,
        "yesNo": yes_no,
        "disaggregation": disaggregation,
        "breakdown": breakdown,
        "monthly": monthly,
        # Nobody validates figures in the trackers yet.
        "validation": "awaiting" if has_results else "missing",
        # Figures corrected on the Data issues page (run.py apply_corrections).
        "corrections": [r["corrected"] for r in rows if r.get("corrected")],
    }


def roll_up(own: dict, children: list[dict], recalculate: bool = False) -> dict:
    """A project indicator's results are the sum of its country indicators.
    Its targets are the ones written on the project row of the sheet, when there are any.
    With `recalculate` (totals = "recalculate" in projects.toml) its targets, including
    female/male/youth, are always the sum of the country targets instead."""
    numbers = [c for c in children if c["kind"] == "number"]
    if own["kind"] == "number" and numbers:
        achieved = {"direct": None, "indirect": None}
        months: dict[str, dict] = {}
        for c in numbers:
            for k in ("direct", "indirect"):
                achieved[k] = add(achieved[k], c["achieved"][k])
            for m in c["monthly"]:
                cur = months.setdefault(m["month"], {"month": m["month"], "direct": None, "indirect": None})
                cur["direct"] = add(cur["direct"], m["direct"])
                cur["indirect"] = add(cur["indirect"], m["indirect"])
        own["achieved"] = split(achieved["direct"], achieved["indirect"] if own["countsPeople"] else None)
        own["monthly"] = [dict(m, indirect=m["indirect"] if own["countsPeople"] else None) for _, m in sorted(months.items())]
        # No target on the project row (or recalculating): use the sum of the country targets.
        for k in ("direct", "indirect"):
            if (recalculate or own["target"][k] is None) and (k == "direct" or own["countsPeople"]):
                vals = [c["target"][k] for c in numbers if c["target"][k] is not None]
                own["target"][k] = clean(sum(vals)) if vals else None
        if own["disaggregation"] is None and recalculate and own["countsPeople"] and any(c["disaggregation"] for c in numbers):
            empty = {"target": split(), "achieved": split()}
            own["disaggregation"] = {g: dict(empty) for g in ("women", "men", "youth")}
        if own["disaggregation"] is not None:
            for g in ("women", "men", "youth"):
                for part in ("achieved", "target") if recalculate else ("achieved",):
                    total = {"direct": None, "indirect": None}
                    for c in numbers:
                        if c["disaggregation"]:
                            for k in total:
                                total[k] = add(total[k], c["disaggregation"][g][part][k])
                    own["disaggregation"][g][part] = split(total["direct"], total["indirect"])
    elif own["kind"] == "number" and children and all(c["kind"] == "yes-no" for c in children) \
            and own["target"]["direct"] is None and own["achieved"]["direct"] is None:
        # A yes/no indicator whose answers are only on the country rows (Venezuela 1.1.1).
        own.update(kind="yes-no", unit=None, countsPeople=False, monthly=[], baseline=None,
                   target=split(), achieved=split(), disaggregation=None, breakdown=[])
        pick = lambda part: next(((c["yesNo"] or {}).get(part) for c in children if (c["yesNo"] or {}).get(part)), None)
        answers = [(c["yesNo"] or {}).get("achieved") for c in children]
        own["yesNo"] = {"baseline": pick("baseline"), "target": pick("target"),
                        "achieved": ("yes" if all(x == "yes" for x in answers) else "no") if any(answers) else None}
    if own["kind"] == "yes-no" and own["yesNo"] and children:
        answers = [(c["yesNo"] or {}).get("achieved") for c in children]
        if any(answers):
            own["yesNo"]["achieved"] = "yes" if all(x == "yes" for x in answers) else "no"
    own["validation"] = roll_validation([c["validation"] for c in children]) if children else own["validation"]
    # A correction to a country figure also changes the project total.
    own["corrections"] = own.get("corrections", []) + [x for c in children for x in c.get("corrections", [])]
    return own


# ---------------------------------------------------------------------------
# The whole dataset
# ---------------------------------------------------------------------------

def build(rows: list[dict], projects_cfg: list[dict], countries_cfg: dict, months_by_project: dict, today: date) -> dict:
    this_month = f"{today.year:04d}-{today.month:02d}"
    country_info = countries_cfg.get("countries", {})
    projects, outputs = [], []
    country_projects: dict[str, list[str]] = {}
    country_last: dict[str, str] = {}

    for p in projects_cfg:
        prow = [r for r in rows if r["project"] == p["name"]]
        if not prow:
            continue
        all_months = months_by_project.get(p["name"]) or []
        elapsed = [m for m in all_months if m <= this_month]
        share_elapsed = len(elapsed) / len(all_months) if all_months else 0
        finished = bool(all_months) and all_months[-1] < this_month
        output_ids, project_countries = [], []

        for oi, out_name in enumerate(dict.fromkeys(r["output"] for r in prow)):
            oid = f"{p['id']}-o{oi + 1}"
            orows = [r for r in prow if r["output"] == out_name]

            # Project-level indicators, in sheet order.
            codes = list(dict.fromkeys(r["indicator_code"] for r in orows if r["indicator_code"]))
            project_inds = {}
            for ki, code in enumerate(codes):
                irows = [r for r in orows if r["indicator_code"] == code]
                title = next(r["indicator"] for r in irows if r["indicator"])
                own = [r for r in irows if r["level"] == "project"]
                project_inds[code] = {
                    "id": f"{oid}-k{ki + 1}",
                    "code": None if code.endswith("*") else code,  # * = made up by the reader
                    "frameworkRef": None,
                    "title": title,
                    **figures(own, title),
                }

            # Country indicators: one per country + its own indicator, with funding tranches merged.
            by_country: dict[str, list[dict]] = {}
            groups: dict[tuple, list[dict]] = {}
            for r in orows:
                if r["level"] != "country":
                    continue
                key = (r["indicator_code"], r["country"], r["co_indicator_code"], r["co_indicator"])
                groups.setdefault(key, []).append(r)
            for n, ((code, country, co_code, co_title), grows) in enumerate(groups.items()):
                cid = slug(country)
                parent = project_inds.get(code) if code else None
                title = co_title or (parent["title"] if parent else country)
                ind = {
                    "id": f"{oid}-{cid}-{n + 1}",
                    "countryId": cid,
                    "projectIndicatorId": parent["id"] if parent else None,
                    "code": co_code,
                    "frameworkRef": None,
                    "title": title,
                    **figures(grows, title),
                }
                ind["status"] = status_for(ind, share_elapsed, finished)
                by_country.setdefault(cid, []).append(ind)
                if cid not in project_countries:
                    project_countries.append(cid)
                country_projects.setdefault(country, [])
                if p["id"] not in country_projects[country]:
                    country_projects[country].append(p["id"])
                for m in ind["monthly"]:
                    if (m["direct"] or m["indirect"]) and m["month"] > country_last.get(country, ""):
                        country_last[country] = m["month"]

            indicators = []
            for code, ind in project_inds.items():
                children = [c for cs in by_country.values() for c in cs if c["projectIndicatorId"] == ind["id"]]
                ind = roll_up(ind, children, p.get("totals") == "recalculate")
                ind["status"] = status_for(ind, share_elapsed, finished)
                indicators.append(ind)

            output_status = roll_status([i["status"] for i in indicators])
            outputs.append({
                "id": oid,
                "projectId": p["id"],
                "number": rows_output_no(orows),
                "title": output_title(out_name),
                "pillar": output_title(out_name),
                "status": output_status,
                "budget": None,
                "expenditure": None,
                "indicators": indicators,
                "infrastructure": [],
                "byCountry": [
                    {
                        "outputId": oid,
                        "countryId": cid,
                        "budget": None,
                        "expenditure": None,
                        "status": roll_status([i["status"] for i in inds]),
                        "validation": roll_validation([i["validation"] for i in inds]),
                        "quantumOutputId": None,
                        "indicators": inds,
                    }
                    for cid, inds in by_country.items()
                ],
            })
            output_ids.append(oid)

        projects.append({
            "id": p["id"],
            "name": p["name"],
            "quantumId": None,
            "startYear": int(all_months[0][:4]) if all_months else None,
            "endYear": int(all_months[-1][:4]) if all_months else None,
            "reportingPeriod": {"start": all_months[0], "end": all_months[-1]} if all_months else None,
            "pillar": "Not set",
            "status": roll_status([o["status"] for o in outputs if o["projectId"] == p["id"]]),
            "fundingSourceIds": [],
            "countryIds": project_countries,
            "outputIds": output_ids,
            "budget": None,
            "expenditure": None,
            "nextReportDue": None,
            "demographics": {"total": None, "women": None, "men": None, "youth": None},
        })

    countries = []
    for name, project_ids in country_projects.items():
        info = country_info.get(name, {})
        pos = info.get("position")
        last = country_last.get(name)
        countries.append({
            "id": slug(name),
            "name": name,
            "region": info.get("region", "Arab States"),
            "iso3": info.get("iso3"),
            "position": {"lat": pos[0], "lng": pos[1]} if pos else None,
            # PROVISIONAL: "submitted" = has reported at least one non-zero figure.
            "submission": "submitted" if last else "missing",
            "lastSubmittedQuarter": month_label(last) if last else None,
            "projectIds": project_ids,
            "budget": None,
            "expenditure": None,
            "setAsideAllocation": None,
            "risks": [],
            "demographics": {"total": None, "women": None, "men": None, "youth": None},
        })
    countries.sort(key=lambda c: c["name"])

    return {
        "generatedAt": today.isoformat(),
        "portfolio": {
            "activeProjects": sum(1 for p in projects if p["reportingPeriod"] and p["reportingPeriod"]["end"] >= this_month),
            "countries": len(countries),
            "budget": None,
            "expenditure": None,
            "submissionsReceived": sum(1 for c in countries if c["submission"] == "submitted"),
            "submissionsExpected": len(countries),
            "focalPoint": {"name": "To be confirmed", "title": "M&E focal point", "email": ""},
            "deadlines": [],
            "lastRefresh": today.isoformat(),
        },
        "projects": projects,
        "outputs": outputs,
        "countries": countries,
        "sites": [],
        "fundingSources": [],
    }


def rows_output_no(rows):
    n = next((r["output_no"] for r in rows if r["output_no"] not in (None, "")), None)
    return int(n) if n is not None else None


MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]


def month_label(m: str) -> str:
    return f"{MONTHS[int(m[5:]) - 1]} {m[:4]}"
