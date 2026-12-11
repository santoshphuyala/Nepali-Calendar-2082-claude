# Nepali Calendar 2082 (Bikram Sambat) — PWA

A single-file, offline-capable Nepali (Bikram Sambat) calendar with income/expense
tracking, budgets, habits, bills, recurring entries, birthdays, travel/gift planners,
a **BS ⇄ AD converter** and an **age calculator**.

Everything lives in `index.html`. No build step, no framework, no backend — open the
file or serve the folder.

```bash
python3 -m http.server 8080        # or: npm start
# then open http://localhost:8080/index.html
```

---

## Date handling (the important part)

All dates stored by the app are **BS** (`{year, month, day}`). Every feature converts
through one single source of truth in `index.html`.

| Item | Value |
| --- | --- |
| Calendar table | BS **1975 – 2100**, verified against Nepal's official patro |
| Anchor | BS 2000-01-01 = AD 1943-04-14 |
| Conversion | UTC-midnight arithmetic (no timezone/DST drift) |

Guarantees covered by tests:

* every one of the **46,022 supported BS days** round-trips BS → AD → BS exactly;
* no gaps or overlaps at any month or year boundary;
* impossible dates (`2082-13-01`, `2082-02-32`, year 1974/2101) **throw** instead of
  silently producing a wrong date;
* the same calendar day resolves to the same BS date in UTC+14 and UTC−11.

### Bugs that were fixed in this area

* **The calendar table was wrong from BS 2083 onward.** Month lengths for 2083–2090
  did not match the published patro, so every future date, countdown, budget month and
  age was off (e.g. BS 2084-01-01 resolved to 2026-04-15 instead of 2027-04-14).
  Only 2080–2082 were correct, and only 1975+ data existed at all. The table now
  covers 1975–2100 with verified values.
* **`bsToAd` crashed for BS years before 2081**, and returned a wrong date for invalid
  months (month 13 rolled into the next year).
* **`getDaysInNepaliMonth` returned `30` for unknown years**, hiding bad data and
  corrupting every later conversion.
* **Day arithmetic used local time and `Math.floor`**, so dates could shift by a day
  in some timezones/DST settings. It is now UTC-based.
* **`calculateDaysUntil` added `365`** to wrap into the next year, which is wrong in
  leap-length years and across month-length changes. Replaced with real day maths.
* **Age was `today.year - birthYear`**, i.e. off by one for anyone whose birthday had
  not happened yet. There is now a proper `getAgeBS()` returning years/months/days.
* **Year/Day views were missing from the page**, so the Year and Day buttons threw a
  `TypeError` on every click and the calendar stopped rendering.

---

## BS date picker everywhere

Native `<input type="date">` is AD-only, so the app never uses it for BS entry.
`mountBsPicker()` provides one picker (year/month selector + day grid + "Today") and
every date field uses it:

* Birthday reminders
* Holiday manager
* Recurring transaction start date
* Travel planner start and end dates
* Gifts & wishes occasion date
* Age calculator (birth date + optional "as of" date)
* Converter (BS side)

Previously these were three separate `Year / Month / Day` number boxes with no
validation — it was possible to save `2082-02-32`, which then crashed or silently
corrupted conversions. All forms now validate before saving, and travel plans reject
an end date that precedes the start date.

---

## New tools

* **BS ⇄ AD converter** (🔁 in the header): pick a BS date or an AD date and get the
  other side plus the weekday in both English and Nepali.
* **Age calculator** (🎂 in the header): birth date in either BS or AD, age as of today
  or a chosen BS date, plus total days/weeks/months and the next-birthday countdown.

---

## Other bugs fixed

| Area | Problem |
| --- | --- |
| Service worker | `sw.js` cached `manifest.json`, but the file was named `manifest.jspn` **and** the worker was never registered — offline mode and install did not work. |
| Manifest | Renamed to `manifest.json`, linked from the page, JSON validated. |
| Startup | Exposing handlers to `window` was all-or-nothing: one missing function threw and every `window.*` handler plus `init()` never ran. Now guarded per handler. |
| Recurring transactions | Re-posted a new entry on **every** run (init, hourly timer, render), duplicating money records. Now idempotent per period and honours the start date; `week`/`year` frequencies work. |
| Bills | `dueDay - today.day` broke across month boundaries and reported overdue bills as paid. Now counts real days and clamps to the month length. |
| Budgets | Dividing by an empty/zero limit produced `NaN%`; invalid input is rejected. |
| Habits | Streaks counted gaps of a missing day (an off-by-one in the day-diff test), and a broken completion date crashed the list. |
| Monthly summary | The markup existed but nothing ever filled it (income, expenses, balance, holidays, tasks, notes, top categories). Now rendered on every calendar render. |
| Month grid | The trailing-day calculation subtracted the weekday header row twice, so the last row was inconsistently filled. Now always a full 6×7 grid. |
| Entries | `Date.now()` ids collided for entries created in the same millisecond, making delete/complete hit the wrong record. |
| Financial form | An empty amount saved `NaN` into the ledger. Amounts are now validated. |
| PIN | The toggle showed "enabled" without a PIN being saved, so no lock ever appeared. |
| CSV export | Titles/descriptions containing `"` broke the file, and Devanagari text was mangled in Excel. Now RFC-escaped with a UTF-8 BOM. |
| Import | Any JSON — even an array or partial object — replaced all data with no rollback. Now validated, merged with defaults, and restored on failure. |
| Search | The "All" chip never highlighted, and missing arrays crashed the search. |
| "About" link | Called `window.showAbout()`, which did not exist. |
| Duplicate file | `Nepali cal Ash26.html` was a byte-identical copy of `index.html`. It now redirects to the app. |
| Time left open | The calendar never refreshed after midnight; it now re-runs daily tasks and re-renders when the tab becomes visible. |

---

## Tests

```bash
npm install        # only needed for the DOM tests (jsdom)
npm test
```

* `tests/conversion.test.js` — 36 checks: known anchors, exhaustive round-trip,
  continuous month/year boundaries, invalid-input rejection, age maths, timezone
  independence.
* `tests/app.test.js` — 38 checks: every `getElementById` target exists, every inline
  `window.*` handler is exposed, no raw date triples remain, then a jsdom run of the
  real app (grid rendering, BS picker, birthday save, travel validation, converter,
  age calculator, recurring/budget/bill/summary output).
