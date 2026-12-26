# Due North

Every due date from every class in one place, as an Android app and as a web page. It reads the calendar file from Brightspace, the syllabus (PDF, Word or pasted text) and emails from professors, and you can type things in too. It reminds you before things are due, plans your studying for exams and works out what you need on the final. No account, no server, and it works offline.

Built with Claude. The idea and what it needed to do are mine.

## Run it

```
npm install
npm run build
npm start
```

Then open http://localhost:8000.

`npm test` runs the tests. They need no browser: they check the reading of dates, tables and calendar files, the matching of the same work across sources, the reminders, the grade maths and the study plans.

## The Android app

Open the `android` folder in Android Studio and press Run, or build it from a terminal:

```
cd android
./gradlew assembleRelease
```

The app shows the same screens from files inside it, and adds what a web page can't do: reminders that ring while it's closed, and "Share" from other apps, so a syllabus or an email can go straight in. It's about 500 lines of Kotlin with no libraries. The screens call the phone through `src/ui/phone.ts`, and `Phone.kt` is the other end. The app can't go online at all. What you add is kept in its own storage, and in the phone's Google backup if that's on.

A release is signed with the key named in `android/key.properties` (`file`, `alias` and `password`). That file and the key stay out of the repo. Without them it gets a test key, which is fine for trying it out.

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
| Match | `src/match.ts`, `src/sameClass.ts` | The same homework in three places is one entry with three sources, even when each place calls the class something else. |
| Plan | `src/weeks.ts`, `src/plan.ts`, `src/check.ts`, `src/grades.ts` | Busy weeks, study days before an exam, a weekly check of each class, and grades. |
| Remind | `src/reminders.ts` | Works out when to ring and what to say. The Android app only has to ring. |
| Remember | `src/state.ts`, `src/ui/store.ts` | Kept in the browser on this device. There's a backup file to move it or keep it safe. |

## When two sources disagree

The syllabus says Friday and Brightspace says Sunday. The app doesn't pick one quietly. It flags the task, shows both with where they came from, and uses the earlier date until you settle it. Being early is the safe way to be wrong.

## What it gets wrong

Every professor lays out a syllabus differently, so reading one is guesswork. On 18 real syllabi it had never seen, the first try got 160 of 286 deadlines right. The mistakes it made there have since been fixed where a general rule could fix them, which brought those same files to 262, but a new layout can still trip it up. So:

- nothing goes on the list until you tick it
- dates it saw but couldn't place are listed under the results, though it can still miss some without saying so
- borrowed or counted dates say so

The Brightspace calendar is the one to trust. Use the syllabus for what isn't on there.

It can't read scanned pages (pictures of text). And a web page can't ring while it's closed, so without the Android app, send the due dates to your phone's calendar instead.

## Files

- `index.html`, `style.css`, `js/`, `vendor/`, `fonts/`, `icons/`, `sw.js`, `manifest.webmanifest` are the finished page. Any static host can serve this folder as it is.
- `src/` the TypeScript source, with the screens in `src/ui/`; `tests/` the tests
- `android/` the Android app
- `tools/vendor.mjs` copies the libraries into `vendor/`; `tools/offline-list.mjs` lists the files `sw.js` keeps for offline use

## Credits

[Preact](https://preactjs.com) (MIT), [PDF.js](https://mozilla.github.io/pdf.js/) (Apache 2.0), [Phosphor](https://phosphoricons.com) icons (MIT) and the [National Park](https://github.com/benhoepner/National-Park) typeface (SIL Open Font License). Licences are in `vendor/LICENSES.txt`.
