# CB M&E Platform: context for Claude

## What this is
A web platform for the **UNDP Crisis Bureau** to track results, resources and risk across its crisis portfolio, viewed **by project, by country and by funding source**, plus an Analytics area. It links results against global framework targets to budget and expenditure, and should eventually draft quarterly report content from validated data.

- **Users:** UNDP staff only: senior management (CB/CO), C3RT, and CO staff linked to projects. The site will need a login (see Hosting).
- **Data:** a pipeline will feed the app automatically. The real data isn't known in detail yet, so the plan is **front end first with sample data, then connect data as it comes in.** Expected sources: **Quantum** (UNDP ERP: budget/expenditure, project and output IDs), **country office (CO) results submissions**, and a **master Excel** (the Mural says progress charts pull from it).
- **Owner:** not a professional developer. Explain things plainly and say what to run.

## Real data (arrived Nov 2026)
Results come from three Excel tracker workbooks, one per project, all built on the same template. They're kept in `data/raw/` (gitignored, never commit):
- **REVIVE 1**: June 2025 – June 2026 (file "Master Monitoring – Progress tracking for all 6 COs")
- **REVIVE 2**: July 2026 – July 2027 (donor: ROK)
- **JSB Global Project**: April 2026 – April 2027

`npm run data` runs `pipeline/` (Python + openpyxl). It writes `data/out/tidy.csv` (one row per figure, with its source cell) and `data/out/report.md`. See `pipeline/README.md`. Owner decisions so far:
- **Targets come from the "Master Results Tracker" sheet.** Ignore the "Chapeau Results" revised targets.
- Monthly results come from **country rows only**. The sheets' project-level result rows and Total columns have formula errors.
- A 0 in a past month means "not yet achieved". Treat it as a real zero.
- **JSB: don't trust the sheet's totals** (30 Nov 2026). Project-level targets, including female/male/youth, are the sum of the country targets (`totals = "recalculate"` in `projects.toml`). The sheet's Total column isn't checked. Trust the new numbers as they come. "Global JSB 2025" in UNDP emails is the same project.
- **REVIVE 2 E17:** the project indirect target leaving out El Obeid's 2,600 is intended. Accepted in `pipeline/config/corrections.toml`, which also repairs typed-over labels (JSB B111 "ac" → Somalia 1.5) so they don't block updates.
- **Additional funding is reported under one country.** "Sudan (El Obeid)" is extra funding for Sudan, not a separate country. Syria and PAPP-Gaza will get additional funding too. Labels are listed under `[additional_funding]` in `pipeline/config/countries.toml`, and the tidy table keeps them in a `funding` column.

The workbooks hold **results only**: no budget, expenditure, risks or funding data. Each project has its **own outputs and KPIs**, with two levels: the project indicator, and each CO's own indicator under it. Direct and indirect targets are set separately. `types.ts` and the sample data in `mock.ts` follow this shape (Nov 2026).

**Local real-data preview:** the pipeline also writes `data/out/dataset.json` in the `types.ts` shape (`pipeline/build.py`). `npm run dev:data` (Vite mode `localdata`) serves that file at `/local-data/dataset.json` through a dev-only middleware in `vite.config.ts`, and `api.ts` reads it. The production build never contains real data: the published site loads it after sign-in from Vercel storage (see Hosting decision). `npm run dev` uses the sample data. **Don't commit or push without asking.** The "on track", "submitted" and validation rules in `build.py` are provisional.

**Still to come (colleague's message, 24 Nov 2026):** financials (a UNDP colleague manages them for all three projects; owner will come back to this), map geocodes (being consolidated from COs), access to the latest REVIVE 1 tracker. Risk registry and trends and gaps are "under development" on UNDP's side. RAPIDA and Impact Dashboard links are on `/analytics` (RAPIDA is a UNDP SharePoint page).

**Don't load CSV exports of the trackers.** They hold displayed values: decimals are rounded (a 0.8 target became 1) and zeros shown as "-" become blank. Ask for the `.xlsx`.

## Sign-in (Nov 2026)
One shared username and password for the whole site, checked on the server. Nothing is sent before sign-in. The logic is in `server/auth.ts`. On Vercel it runs from `middleware.ts` (Vercel Routing Middleware, uses `@vercel/functions`). Locally, `loginGate` in `server/local.ts` runs it.
- Credentials come from `SITE_USERNAME` / `SITE_PASSWORD`: locally in `.env.local` (gitignored), on Vercel in Project → Settings → Environment Variables. **Never put them in code or commit them.** If they're missing on Vercel, the site shows "Sign-in is not set up".
- `SITE_LOGIN=off` turns sign-in off on the local dev server only. It's used for headless screenshots.
- This is a shared password, not per-person accounts. Moving to UNDP sign-in (Cloudflare Access or Entra ID, see Hosting) replaces it.
- The Vercel middleware is untested until it's pushed: check the live site after the first push.

## Update data page (`/update`, Nov 2026)
Owner's choice, ideas 1, 2 and 5 from a brainstorm about non-technical users. It works with `npm run dev:data` (server: `localData` in `server/local.ts`, at `/local-api/`) and on the published site (server: `server/online.ts`, at `/api/update/`). Both answer the same requests. Form logic shared by both is in `server/manual.ts`. The client is `src/data/updates.ts`. With `npm run dev` (sample data) the page says updating isn't available. It has a "How to update the data" guide for the occasional updater.
1. **Automatic updates:** the dev server watches `data/raw/` (and `TRACKERS_FOLDER`, e.g. a OneDrive-synced SharePoint folder) and re-runs the pipeline. Open pages get a "New data arrived" banner (Vite HMR custom event `cbme:data-updated`).
2. **Upload → check → publish:** uploads go to `data/staging/<id>/`. The pipeline runs there with `--folder/--out/--compare`, and the page shows `report.json` and `changes.json`. Publish copies the files to `data/raw/<today>/` and re-runs. Publishing is blocked while there are errors.
3. **Forms:** risks, map sites, donors, contacts and photos are saved to `data/manual/`. **Donors** (Dec 2026, `cleanDonor`/`mergeDonors` in `server/manual.ts`) become the dataset's `fundingSources`: name, type, agreement, years, amount per project and reports owed. They also set each project's `fundingSourceIds` and `nextReportDue`, and the home page deadlines. Spending by donor, pillar or output isn't known, so those stay empty and the empty charts are hidden. The dev server merges them into `dataset.json` when serving it. They aren't part of the pipeline.
When the platform is hosted, these endpoints (`/local-api/*`) need a real server and storage.
4. **Download and example** (Dec 2026, owner's choice "current tracker, ready to edit"). "Data in the platform now" has a **Download** link per project (`download/<projectId>`: the published `.xlsx`, unchanged) and **See an example** (`example/<projectId>`). The example comes from `pipeline/example.py`: the same workbook, a "EXAMPLE - read me" tab first with instructions, and every figure the pipeline reads replaced by a made-up number. It follows the main tab's formulas to the country tabs (`=MYA!D8`) and changes the number where it's typed. Online, `api/process.py` makes it (`{"example": …}`) and it's kept at `published/<id>/example-<project>.xlsx`. **The example holds real indicator titles and country names: serve it only behind sign-in and never commit it.** Uploading it is refused: by its "EXAMPLE" file name, and by the read-me tab (`EXAMPLE_TAB` in `reader.py`).

## Finances page (`/finances`, Dec 2026)
Owner's choice: **embed the finance team's Power BI report ("C3RT PMU Dashboard") instead of copying the figures**, so the money data stays in UNDP's systems. Finance data is by country office, not by output. The link and the dashboard pages are in `src/data/finance.ts` (Power BI "secure embed": each viewer signs in with their UNDP account and needs access to the report in Power BI; never use "Publish to web"). Tabs, in the report's page order (owner, 23 Dec 2026): REVIVE I, PAPP DM (not linked to a project), REVIVE II, Venezuela (VEN, not a tracker project), JSB HDP 2026, JSB HDP 2026 HQ. The report also has JSB GCF and JSB Mission Transition pages, not added (no addresses yet). REVIVE I and PAPP DM were added 23 Dec 2026; their pages were matched by the order the owner sent the addresses (REVIVE I, then PAPP DM): confirm it. The page description is the owner's wording (BC report from Quantum; financial closure follows the AAA report). Project pages link to their tab. Each tab opens its page (`pageName`: the last part of the browser address on that Power BI page) with Power BI's page list hidden. The page-to-tab match was assumed from the order the owner sent the addresses (REVIVE II, VEN, JSB HDP 2026, JSB HDP 2026 HQ); confirm it. The Budget / Delivery tiles stay empty.

## Design sources (read these before changing screens)
- `docs/design/mural-board.pdf`: the original wireframes, 13 frames
- `docs/mural-notes.md`: **every sticky note transcribed**, including the real KPI lists per output. The notes are small in the PDF; use this file. The owner says many notes were thinking from the planning stage: keep them in mind, but they aren't strict requirements.
- `docs/design/prototype.html`: a clickable HTML prototype built from the Mural, UNDP-branded, placeholder values. The current React app follows it, **but the prototype has known errors versus the Mural** (see below).

## Stack and commands
React 19 + TypeScript + Vite + React Router 7. Charts are plain SVG (`src/components/charts.tsx`). The map uses Leaflet with an OpenStreetMap basemap (`src/components/MapPanel.tsx`). Pages only pass points to `MapPanel`, so the basemap or library can change in that one file. OpenStreetMap borders are not the UN's official ones: agree the basemap with UNDP before launch.

```
npm install      # once
npm run dev      # http://localhost:5173, sample data
npm run data     # read the trackers in data/raw → data/out (tidy.csv, report.md, dataset.json)
npm run dev:data # http://localhost:5173 with the real tracker data and the Update data page (local only)
npm run build    # typecheck + production build (sample data only)
```

## Architecture rules
- **All data goes through `src/data/api.ts`** (reading) and `src/data/updates.ts` (the Update data page's writes). Pages never import `mock.ts` directly. Switching to real data = set `VITE_DATA_SOURCE=api` + `VITE_API_BASE_URL` (see `.env.example`) and implement the fetch paths in `api.ts`.
- **`src/data/types.ts` is the contract** between the UI and the pipeline. Missing values are `null` and render as "—".
- One file per screen in `src/pages/`. Routes are listed in `src/App.tsx` with the prototype's screen codes (LP, A, C1–C3, P1–P3, F1–F3).
- Shared UI is in `src/components/` (`ui.tsx`, `blocks.tsx`, `IndicatorCard.tsx`, `charts.tsx`, `MapPanel.tsx`, `ViewToggle.tsx`).
- Styling: one stylesheet, `src/styles/global.css`, UNDP Blue `#0468B1`, Lora for headings. Light theme only.
- List-page filters live in the URL query string.
- **Never commit real data or secrets.** `.gitignore` blocks `.env`, `/data/`, `*.xlsx`, `*.xls`, `*.csv`. The repo is private, but this still applies.

## Outputs and KPIs
- **Each project has its own results framework.** Output titles, numbering and KPIs differ between projects. An output can be unnumbered (`number: null`, e.g. "Cross-cutting (Gender)").
- **There are two levels.** `Output.indicators` are project KPIs. `Output.byCountry[].indicators` are `CountryIndicator`s: each CO's own wording and code, linked by `projectIndicatorId`. It is `null` for indicators the trackers list under "Others", which don't roll up. A project KPI's figures are the sum of its country indicators.
- **Direct and indirect stay separate** (`Split`). Each has its own target, and they're never added together, in case of double counting. Progress % uses the direct figures.
- KPI kinds: `number`, `percent` (0–100, not summed) and `yes-no`. Units go in `unit` (e.g. tonnes, m²). Results are monthly (`monthly`).
- **There are no output-level targets** (Mural note, confirmed by the trackers). Outputs show "X of Y indicators on track" instead.
- The project page shows a **map of participating countries** (owner's choice, Nov 2026). The old chart that added up all KPIs is gone.
- Sample frameworks are in `mock.ts`. `REVIVE_FRAMEWORK` uses the Mural's KPI wording, with codes, units and IRRF refs from the REVIVE 2 Results Framework sheet. `JSB_FRAMEWORK` shows a differently organised project. All figures are made up.
- Demographics are female, male and youth only.
- The "Type of infrastructure" tab shows when an output has an infrastructure breakdown.

## Miro board review (Dec 2026)
The owner's Miro board ("M&E C3RT") is the same 13 frames as `docs/mural-board.pdf`. Changes made to match it:
- RAPIDA and Impact Dashboard cards (`AnalyticsLinks` in `blocks.tsx`) are at the bottom of the country, country-output and donor pages, as well as on `/analytics`.
- Country-output pages show that country's photos.
- Until geocodes arrive, maps fall back to country points (the countries map sizes them by number of projects) with a note.
- Empty budget/spending boxes link to `/finances` instead. Pages that have no donor amounts hide those charts and figures.

## Open decisions: ask the owner, don't decide alone
- **What the Mural toggle means.** It's implemented as List/Map. This is a guess.
- **Funding coverage gap view**: suggested on the Mural, not built.
- **"Humanitarian"** appears as a project on the Mural donor frame but isn't in the data.
- **Donor attribution rule:** pro rata to funding share, or earmarked outputs only. Shown as "to be agreed".
- **Analytics as a layer:** a note suggests making Analytics "a layer not a fourth view" on the landing page. Currently it's a fourth tile, a nav item and its own page. What "layer" means in practice isn't agreed.
- **Report availability by year:** a note suggests this instead of "Report due" on `/funding-sources`. Currently that page has a Report due filter and shows the next report date on each card.
- **When is a KPI "on track"?** The trackers don't say. `status` needs a rule from the owner (e.g. achieved ≥ the share of target expected by now) before the pipeline can set it. **Until then the labels are hidden** (owner, Dec 2026): `SHOW_ON_TRACK = false` in `src/lib/settings.ts` hides status badges, "X of Y on track" counts and the status filter.
- **Activity level:** the purpose note says results are tracked by country, output *and activity*. The data model stops at output and KPI.
- **What "ID" means:** probably Impact Dashboard ("Analytics and linkage with ID").
- **Who sees what:** the planning board says CO staff are "linked to projects". This may mean access limited by project.
- **Pillar vs output:** the purpose note tracks spending "by country, output and pillar", so pillars are probably a separate thing from outputs. The real pillars aren't known. The sample data reuses the output names as pillars, which is why "Expenditure by pillar" and "Expenditure by output" on the donor page show the same figures. Keep both charts until this is answered.

## Other to-dos
Impact Dashboard / Earth Engine layer on the map; approved basemap (UN boundaries); "Generate report draft" buttons are stubs; risk registry beyond the simple risk form; trends and gaps; an approval (validation) step, idea 4 from the brainstorm.

## Period selector and Data issues (Dec 2026)
- **Period selector** is on the output pages only (project output KPIs tab, country output). The project, country and donor pages show no result figures, so it was removed there. Logic is in `src/lib/period.ts`, and the value is kept in `?period=`. "Since start" (default) shows the data as is. "This year" and "Latest quarter" add up the monthly figures of `number` KPIs over that window. The window ends at this month, or at the project's last month if the project has ended. Targets, percent and yes/no KPIs, and the female/male/youth and other breakdowns aren't by month and stay as they are. The cards say so.
- **Data issues page** (`/data-issues`, idea 3): the published data's check (`report` from `/status`), grouped by country and by kind of issue, with filters for project, country and kind. The pipeline tags each issue with the `country` and `indicator` of its spreadsheet row (`describe` in `pipeline/run.py`). Older reports don't have these tags, and their issues show under "Project level". It's in the nav only when updates are available (real data).
- **Mark as checked / Correct a figure** (owner's request, Dec 2026). Both are saved with the forms data (`checks`, `corrections` in `server/manual.ts`).
  - A check hides an issue by its key (`project|where|message`). If the figure changes, the message changes, so the issue comes back.
  - A correction is a new value for one tidy-table cell. The pipeline applies it before the checks (`apply_corrections` in `pipeline/run.py`), so project sums and issues update. **It's used only while the spreadsheet still has the old value (`was`).** Once the country office changes the cell, the spreadsheet wins again. `report.json` lists each correction's status.
  - Saving or removing a correction re-reads the published spreadsheets. Locally, `update()` reads `data/manual/manual.json` by default. Online, `rebuild()` in `server/online.ts` calls `api/process.py` with `rebuild: true`, and uploads also pass the corrections.
  - Which figures an issue offers comes from `figures` in the report: the cell itself, and for a target its total/female/male. Issues about the sheet's Total column, missing targets or skipped rows can only be checked.

## Country page, statuses, corrected label (Dec 2026)
- **Outputs open in place on the country page** (`OutputSection` in `CountryPage.tsx`), as the board asks ("clicking on locations will expand the output section and will show kpis, images and progress"). Each output opens to show its KPIs (direct achieved/target, progress), that project's photos and a link to the full page. A map site with an `outputId` opens its output and scrolls to it (`select` + `onSelect` in `MapPanel`). The opened outputs are kept in `?open=`.
- **"Submitted / Missing" relabelled.** `build.py` sets `submission` to "submitted" when a country has any result, and `lastSubmittedQuarter` to the latest month with results. Nobody submits anything in a formal sense. The labels now say "Results reported" / "No results yet" and "Latest results <month>". The home tile is "Countries with results reported". The countries page panel is "No results reported yet". There's no "this quarter" or "validated" claim.
- **Corrected label:** `build.py` gives each indicator `corrections` (from rows marked by `apply_corrections`). A project KPI includes its countries' corrections. `IndicatorCard` shows "Corrected on the platform: … was → now".
- **Percent detection:** a title starting with "Number of" (or no./#/total/volume/amount) is a count even if it contains "%" (`COUNT_TITLE` in `build.py`). REVIVE 1 DRC 2.1.1 "(97% women and girls)" was showing 8000%.

## Owner's review (23 Dec 2026)
- **Six projects:** REVIVE 1, REVIVE 2, JSB HDP 2026, PAPP-Gaza Debris Removal, Venezuela Debris Removal, Ukraine Debris Removal and Energy Restoration (not yet in Quantum). The last three have no tracker: `server/projects.ts` adds them (and the country Venezuela) when the data is served (`addPlannedProjects`, called from `mergeManual`), so no re-upload is needed. When one gets a tracker, add it to `projects.toml` with the same id and remove it there. The JSB tracker project is **shown as "JSB HDP 2026"** (`DISPLAY_NAMES` there). The pipeline, Data issues and corrections still use "JSB Global Project", so the upload comparison and issue keys don't change. Finance tabs VEN and PAPP DM link to the Venezuela and PAPP-Gaza debris projects (PAPP DM read as PAPP debris management: confirm).
- **PAPP-Gaza Debris Removal has results** (owner, 23 Dec 2026): the REVIVE 1 tracker's "PAPP_DM" tab. It's a simple quarterly table (one row per indicator, Q1–Q4 2026), read by `pipeline/quarterly.py` (`format = "quarterly"` in `projects.toml`, listed after REVIVE 1 with the same `file`). A quarter's result goes on its last month. "(TOTAL/Male/Female/Youth)" rows are one indicator; "Direct X"/"Indirect X" rows are one indicator with both splits. Both projects come from one file: an upload of the REVIVE 1 file updates both (`globMatches` skip in `local.ts` check, file lookup in `online.ts` download), and the Update page shows Download/example only on the REVIVE 1 row. The example also fakes the PAPP_DM figures.
- **Venezuela Debris Removal** has a tracker ("VEN Debris Management - Results Tracker.xlsx", tab "VEN DM"), the same template as the REVIVE trackers: one country ("Venezuela Total" rows), districts (Distrito Capital, La Guaira, Miranda) as sub-rows, months August to August. **The sheet gives no year: `first_month = "2026-08"` is assumed** (figures up to November); confirm with the owner. A "<country> Total" row has no wording of its own (reader.py). A yes/no indicator answered only on country rows becomes yes/no at project level too (`roll_up` in build.py). Indicators with no rows at all (e.g. Output 3) aren't shown.
- `data/raw` holds only dated folders (owner asked to tidy it, 23 Dec 2026). The first versions are in `2026-11-13`.
- **Donors:** Japan funds JSB, Korea (ROK) funds all the others. Entered on the Donors form; amounts not known yet.
- **Project cards** show countries, Budget, Utilization and Results tracked. Budget and spending per project aren't in the data yet (they're in Power BI), so they show "—".
- **Home:** "Responsible" is fixed to Joelle-Seme Park, M&E focal point (`FOCAL_POINT` in `src/lib/settings.ts`). Next deadlines removed. **Contacts aren't needed**: the Contacts tab is gone (the server route stays, unused).
- **Verification replaces "Awaiting validation":** five levels set by hand per country indicator on the country output page (`VerifyControl`): Evidence on file, Field-verified (UNDP), Remotely verified, TPM verified, Final / reported. Saved as `verifications` in the forms data, keyed by the country indicator id. `mergeVerifications` gives project KPIs a level only when all their countries with results share it, otherwise "Verified in X of Y countries". Unset: "Reported by country office" or "No results yet". None is set automatically. Country indicator ids end in a row number, so a verification can drop off if rows move in the tracker.
- **Indicator cards:** no "Global framework ref." line. Female/male/youth show the achieved figure alone when the group has no target. Units: `guessUnit` (`src/lib/indicators.ts`, applied when real data loads in `api.ts`) adds "people", "households" or "units" where the title gives none. Volumes and areas without a unit stay without one.
- **Photos** have a kind: field/progress, before/after, geotagged, satellite image, drone/aerial, event/training, people/human interest (`PHOTO_KINDS`).
- **Kept, with an explanation to the owner:** the Spreadsheets tab (the platform can't read the COs' online Excel by itself) and Data issues (for the two focal points).

## Hosting decision (30 Nov 2026)
Owner: **stay on Vercel. Everyone sees the same thing (no per-person access). A non-technical person updates the data every few months.** The owner agreed to put the real data online behind the shared password, and to keep that password.

**Built (Nov 2026):** the Update data page works on the published site.
- `api/update.ts`: a Node function connecting `server/online.ts` to **Vercel Blob (a private store**: connecting it sets `BLOB_STORE_ID`, and the function uses Vercel's automatic OIDC token. Older stores use `BLOB_READ_WRITE_TOKEN`).
- `api/process.py`: a Python function running `pipeline/run.py` on the uploaded and current spreadsheets. `vercel.json` adds `includeFiles: pipeline/**`. Root `requirements.txt` installs openpyxl.
- `vercel.json` rewrites `/api/data`, `/api/photo/:file` and `/api/update/:route*` to `api/update?route=…`. The SPA rewrite skips `/api/`.
- In storage: `state.json` (what's published), `published/<id>/dataset.json`, `raw/<id>/*.xlsx` (history), `staging/<id>/` (checked but not published, cleaned after a day), `manual.json`, `photos/`.
- Production builds read `/api/data` (`SOURCE = 'online'` in `api.ts`). Until something is published they show the sample data, with a banner linking to Update data.
- There are no automatic folder updates online. Uploads only. A request is limited to 4.5 MB, so photos are shrunk in the browser first.
- Tested locally with a stand-in for Vercel (folder store and the real Python handler), not on Vercel itself. The first deploy needs checking.

## Hosting (earlier notes)
Code lives in this private GitHub repo for now. When the site needs sharing: the easiest option is **Cloudflare Pages + Cloudflare Access** (email one-time code limited to `@undp.org`, free up to 50 users). The more official option is **Azure Static Web Apps + UNDP Microsoft (Entra ID) sign-in**, which needs the Standard plan and UNDP IT to register the app. Before putting real Quantum figures on a host outside UNDP, check with UNDP IT. Nothing in the code depends on this choice.

The planning board also lists **SharePoint** as a constraint, and **Power BI** and **"HTML on sharepoint"** under licences and software. Find out whether these are requirements before choosing a host. SharePoint Online often won't run an uploaded web app like this one, so check with UNDP IT early.
