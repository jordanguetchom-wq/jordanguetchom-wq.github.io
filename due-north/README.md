# Due North

Every due date from every class in one list. It reads the calendar file from Brightspace, the syllabus (PDF, Word or pasted text) and emails from professors, and you can type things in too. It also has a grade calculator and an exam planner. No account, works offline, and nothing leaves your device.

Built with Claude. The idea and what it needed to do are mine.

## Run it

```
npm install
npm run build
npm start
```

Then open http://localhost:8000.

`npm test` runs the tests. They need no browser: they check the reading of dates, tables and calendar files, the matching of the same work across sources, the grade maths and the study plans.

## How it works

| Step | File | What happens |
| --- | --- | --- |
| Get the text | `src/files.ts`, `src/drawnTables.ts`, `src/pdfLayout.ts` | A PDF only says where each word and line sits on the page, so the tables are rebuilt from that. Word files are unzipped and read directly. |
| Cut it up | `src/cutText.ts`, `src/columns.ts`, `src/labels.ts` | Into rows and cells. The headings say which column holds the dates and which one holds the work. |
| Find the dates | `src/findDates.ts`, `src/loneDays.ts`, `src/weekNumbers.ts`, `src/whichTerm.ts` | "Fri, Jan 22", "9/14", "Friday of week 3". Most don't give a year, so the term decides. |
| Find the work | `src/things.ts`, `src/titles.ts`, `src/undated.ts` | "HW 2", "Midterm 1", and lines like "due one week after the lab" that have no date to work out. |
| Put them together | `src/readText.ts` | Each piece of work gets the date beside it, else the row's, else the line above. Anything doubtful gets a note. |
| Read Brightspace | `src/calendarFile.ts`, `src/brightspace.ts` | A calendar file has no guessing in it. Import it again and moved deadlines are updated, not doubled. |
| Look it over | `src/review.ts` | Everything found is shown first. Only what you tick is added. |
| Match | `src/match.ts` | The same homework in three places is one entry with three sources. |
| Plan | `src/weeks.ts`, `src/plan.ts`, `src/check.ts`, `src/grades.ts` | Busy weeks, study days before an exam, a weekly check of each class, and grades. |
| Remember | `src/state.ts`, `src/ui/store.ts` | Kept in the browser on this device. There's a backup file to move it or keep it safe. |

## When two sources disagree

The syllabus says Friday and Brightspace says Sunday. The app doesn't pick one quietly. It flags the task, shows both with where they came from, and uses the earlier date until you settle it. Being early is the safe way to be wrong.

## What it gets wrong

Every professor lays out a syllabus differently, so reading one is guesswork. On 18 real syllabi it had never seen, the first try got 160 of 286 deadlines right. The mistakes it made there have since been fixed where a general rule could fix them, which brought those same files to 262, but a new layout can still trip it up. So:

- nothing goes on the list until you tick it
- dates it saw but couldn't place are listed under the results, though it can still miss some without saying so
- borrowed or counted dates say so

The Brightspace calendar is the one to trust. Use the syllabus for what isn't on there.

It can't read scanned pages (pictures of text), and it can't ring a reminder while it's closed. Export the deadlines to your phone's calendar for that.

## Files

- `index.html`, `style.css`, `js/`, `vendor/`, `fonts/`, `icons/`, `sw.js`, `manifest.webmanifest` are the finished page. Any static host can serve this folder as it is.
- `src/` the TypeScript source, with the screens in `src/ui/`; `tests/` the tests
- `tools/vendor.mjs` copies the libraries into `vendor/`; `tools/offline-list.mjs` lists the files `sw.js` keeps for offline use

## Credits

[Preact](https://preactjs.com) (MIT), [PDF.js](https://mozilla.github.io/pdf.js/) (Apache 2.0), and the [Archivo](https://github.com/Omnibus-Type/Archivo) typeface (SIL Open Font License). Licences are in `vendor/LICENSES.txt`.
