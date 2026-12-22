# Area 501 Dart Page

A small, phone-first site that turns the Raleigh Dart League's weekly "Tons of Newsletter" (an Excel workbook) into one simple page for **one team: Area 501, C Division**.

Owner: Ian Lewis (plays on Area 501). Goal: ship v1 today.

---

## 1. Stack and hosting (all free)

| Piece | Choice | Cost |
|---|---|---|
| Language | TypeScript everywhere (Node 20+) | free |
| xlsx parsing | SheetJS. Install from the SheetJS CDN tarball per their docs, because the `xlsx` copy on npm is stale. Plain `.v` cell values are all we need. | free |
| Front end | Vite + React + TS, built as a static site, mobile first | free |
| Data store | JSON files committed to the repo. No database. | free |
| Scheduler | GitHub Actions cron | free on public repos (private: 2,000 min/month) |
| Hosting | Vercel (Hobby), built from this repo on every push to `main` (`vercel.json`). Domain `raleighdarts.com` (from 2026-11-05; `www.` redirects to it or the other way, set in Vercel), registered at Namecheap, DNS pointed at Vercel (A `@` 216.198.79.1, CNAME `www` to Vercel's project address). The old `area501.lol` stays registered and should redirect to it. | free (domain ~$10/yr) |
| Tests | Vitest | free |
| Domain | Optional | about $10 to $15 a year |

Why this shape: the data changes once a week, so there is nothing to serve dynamically. A cron job does the work, commits JSON, and the static site rebuilds. Every week's JSON stays in git, so trends across weeks come for free later.

Heads-up: GitHub disables scheduled workflows on public repos after 60 days with no repo activity. The weekly data commits keep it alive during the season. Re-enable it after the winter break if needed.

---

## 2. How data flows

```
raleighdartleague.org (WordPress)
   │  scripts/fetch.ts   find the newest newsletter .xlsx, download it to inbox/
   ▼
inbox/Fa26wk07.xlsx
   │  scripts/parse.ts   pure parser: (workbook, teamConfig) -> TeamWeek JSON
   ▼
data/Fa26/week-07.json  +  division-week-07.json (every C team's players, for Scouting)  +  teams-week-07.json (every C team's TeamWeek, for the team picker)  +  league-week-07.json (every division, see section 10)  +  data/latest.json  +  data/manifest.json (processed files)
   │  git commit, then Pages deploy
   ▼
Static React page reads data/latest.json
```

`scripts/update.ts` runs fetch, then parse, then write. It must be idempotent: if the newest file is already in `manifest.json`, it exits without committing.

Keep fetch and parse decoupled. The parser only ever takes a local file path, so a manual upload fallback always works (see section 3).

### Suggested layout

```
CLAUDE.md
scripts/fetch.ts  scripts/parse.ts  scripts/update.ts
src/parser/        one module per newsletter page: page1.ts, page2.ts, page3.ts, page5.ts, leaderboards.ts, page10.ts, names.ts, index.ts
src/app/           React UI
data/              generated JSON (committed), plus hand-entered data/{season}/schedule.json
inbox/             downloaded or manually dropped .xlsx files
fixtures/          Fa26wk06.xlsx, Fa26wk07.xlsx
fixtures/expected/ Fa26wk06.area501.json, Fa26wk07.area501.json   (golden outputs)
reference/ref_parse.py   working Python reference parser. Port its logic; don't ship it.
.github/workflows/update.yml   (cron + manual dispatch + on push to inbox/)
vercel.json                    (Vercel build settings; Vercel deploys on push)
```

### Team config

```ts
export const TEAM = {
  name: "Area 501",
  division: "C",
  aliases: ["Area 501", "Area"], // for matching structured cells, case-insensitive
};
```

Hard-code this for v1. Supporting other teams later only means changing the config.

---

## 3. Getting the file (do this spike first, it takes 15 minutes)

The site is WordPress. Newsletter posts look like:
`https://raleighdartleague.org/2026/09/19/fall-2026-week-07-rdl-tons-newsletter/`
The archive page is `https://raleighdartleague.org/newsletter/`. Each week is a **new** .xlsx file named like `Fa26wk07.xlsx`.

**Spike result (2026-09-23):** every discovery route below (REST posts, REST media, `/newsletter/feed/`, `/feed/`, `/newsletter/`) returned 403 with a Cloudflare "Just a moment..." JS challenge, even from the owner's laptop with a browser user agent. Decision for v1: fallback B (manual drop into `inbox/`). Don't try to get around the challenge; pursue fallback C for a stable link.

**Bot protection is live.** An automated fetch of `/newsletter/` and the post page got blocked with a "bot detection" error, even though the homepage loaded. Test before building automation:

1. From your laptop: `curl -sIL -A "Mozilla/5.0 ..." <url>`, trying each of the discovery routes below.
2. From a GitHub Actions runner, using a throwaway workflow with `workflow_dispatch`. Runners use datacenter IPs, which bot protection often blocks even when your laptop works fine.

Discovery routes to try, in order:
- WP REST posts: `/wp-json/wp/v2/posts?search=tons%20newsletter&per_page=1&_fields=date,link,slug,content`, then regex `href="([^"]+\.xlsx)"` out of `content.rendered`.
- WP REST media: `/wp-json/wp/v2/media?search=Fa26wk&per_page=5&_fields=date,source_url,mime_type`
- RSS: `/newsletter/feed/` or `/feed/`. Take the newest item, fetch its page, and find the `.xlsx` link.
- Guessing the file path (`/wp-content/uploads/YYYY/MM/Fa26wkNN.xlsx`) is **unverified**. Confirm the real path from a post before relying on it.

Be polite: check at most once a day, and send a normal user agent.

**Fallbacks if Actions gets blocked:**
- A. Run `npm run update` on your laptop and push the result.
- B. Download the file by hand, drop it into `inbox/`, and push. `update.yml` also triggers on pushes to `inbox/**` and parses it.
- C. Ask the league webmaster (listed on page 4 of the newsletter) for a stable link, or for the bot rule to allow the fetcher.

**Timing:** the week 7 issue is dated for match night, Wed Sep 23, but was posted Sat Sep 19. A daily cron around 13:00 UTC is plenty.

---

## 4. What's in a workbook

- One sheet per printed page, named `{season}-Wk{week}-Pg{n}`, for example `Fa26-Wk7-Pg2`. Pages 1 to 9, then `Pg10A` to `Pg10H` (one per division). Take season and week from the first sheet name.
- There are **no formulas**. Every cell is a static value, and numbers are real numbers. Win percentages are decimals (0.9167). An empty percentage can be the string `"---"`.
- The newsletter uses `"-"` to mean "nothing". Map it to `null`.
- **Issue N timing:** results and stats run **through week N-1**. Matches are listed for **weeks N and N+1**. Label stats "through week 6" on the week 7 page.

### Pages we use (verified identical in structure across weeks 6 and 7)

**Page 1: issue info and headline**
- `B2`: `The Fall Session of the Raleigh Dart League, week #7, Wednesday, September 23, 2026    Issue #JK951` gives the match date and issue number.
- `H22` = `RDL HEADLINES`. Our line starts in column H with `"C" Division:`. Continuation lines start with spaces. Stop at the next line that doesn't. Rejoin words hyphenated across a line break ("leap-" + "frogs").

**Page 2: standings and last week's results**
- `A1`: `DIVISIONAL TEAM STANDINGS and MATCH RESULTS FROM WEEK 6 (9/16/26)` gives the results week and date.
- The C block starts on the row where column A = `"C" Division` (row 23 in both fixtures). It runs while column C (rank) is non-empty. C has 8 teams.
- Standings: C = rank, D = full team name, F = wins, G = losses, H = points.
- Results sit on the **same rows but in their own order**, not aligned with standings: K = short team name, L = score, M = 301 games won, N = singles cricket, O = doubles cricket, P = 501, Q = 1001 tiebreaker (`W`/`L`/`-`), R = all-star points (ASPs), S = short-handed, T = penalties.
- Consecutive non-BYE rows pair into one match. The **home team is listed second**. A BYE row has M = `(BYE)`. Each match is out of 24 (4 categories x 6 games).

**Page 3: Hot Darts, trophy darts, perfect throws** (the positions on this page move the most)
- Hot Darts (top of the sheet) uses three column groups: A to D, G to J, and M to P. Each group has name `Last, First`, team, value, unit. For example `6.5 | ASPs`, or a blank value with unit `15-dart 301`. A division's section can spill from one group into the next, so scan all three groups for our team.
- Doubles entries span two rows, for example `Massengill, Chad  &` then `  Phillips, Stevie`, with the team on the second row.
- Trophy darts: find `DIVISIONAL TROPHY DART CATEGORIES` in column A. The next row has headers like `C division`, which was column G in both weeks, but find it by text anyway. Categories start where column A is `High In`, `High Out` or `Fast`. The label spans several column A rows (`Fast`/`Singles`/`301`). In the C column you get: `value (m/d/yy)`, then player line(s) (`Ian Lewis &`, `Steve Massey`), then the team. `(none reported)` means the category is empty.
- Perfect Throws: below that, cells like `Name (Team, m/d)`.

**Page 5: matches and the editor's prediction**
- `A1` `THIS WEEK'S MATCHES  (Week 7)` and `H1` `NEXT WEEK'S MATCHES  (Week 8)`.
- Rows 2 to 33. Left side: A = away, B = `@`, C = home, E = `(venue)`. Right side: H, I, J, L. Bye rows: B or I = `BYE - Team Name`. Ignore the column F division labels and just scan every row for our team.
- Predictions start at `A35` `PREDICTIONS FOR THE WEEK`. Text runs down column A (rows 36 to 64), then down column H (35 to 64). Join and collapse whitespace.
  - Featured: `Match #4:  (C Div.)  Menace 2 Sobriety @ Area 501. ... Area it is, 14-10.` Capture up to the next `Match #` or `And the remaining`.
  - Otherwise our pick appears after `And the remaining 15 matches, sorted by division:` as `C Division:  X 15, Y 9;  ...`. Split on `;`. Week 6 exercises this path: `Area 501 16, Pints and Points 8`.

**Pages 6, 7, 8: division leaderboards**
- Two divisions sit side by side. Left: rank A, name C, team D (`C6/ Area 501`), values E, F, G. Right: rank J, name L, team M, values N, O, P. Find `"C" Division` in column C or L. It was on the left at row 36 in both fixtures.
- A blank rank means tied with the row above. Rows like `(four tied)` have no team, so skip them.
- Pg6 = singles W, L, %. Pg7 = singles + doubles W, L, %. Pg8 = ASP, total games played, average.

**Page 10C: every player's stats for C Division**
- Row 1 has headers. Team rows have column B = `C6/ Area 501` (team totals on that row). Player rows follow with B = `C`, C = player number, D = `Last, First`. The block ends at the next `C#/ ` row. Blocks shift by a row or two between weeks as rosters change.
- Column map (verified against the totals):

| Col | Meaning | Col | Meaning |
|---|---|---|---|
| E / F | singles 301 W / L | P / Q | doubles W / L |
| G / H | singles cricket W / L | R | doubles win % |
| I / J | singles W / L | S / T | singles + doubles W / L |
| K | singles win % | U | singles + doubles win % |
| L / M | doubles cricket W / L | V / W | tiebreaker W / L |
| N / O | doubles 501 W / L | X | all-star points |
| | | Y | games played |
| | | Z | all-star point average |
| | | AA | matches played |

### Team-name gotchas (the main source of bugs)

- Page 2 standings (D): full names such as `Menace 2 Sobriety` and `Pints and Points`.
- Page 2 results (K): short names such as `Menace`, `Pints`, `Hump'N`, `Ducks`, `Secrets`, `Mafia`, `Projectile`, and ours, `Area 501`.
- Page 5 sometimes abbreviates, mostly in other divisions: `Appetite for Destruc.`, `DoubleIn StumbleOut` (the standings say `Double In Stumble Out`), `Blonde Leading / Blind`.
- Pages 6 to 10 put a code in front of the name: `C6/ Area 501`, meaning division C, team number 6.
- Prose just says "Area".
- Capitalization drifts between weeks: `Wing & a Plaque` in week 6 became `Wing & A Plaque` in week 7.

Rules: normalize (trim, collapse spaces, lowercase) before comparing. To match our team, check against `TEAM.aliases`. To turn a short opponent name into a full one, find the single division standings name that contains the short name as a whole word. If there isn't exactly one match, keep the raw text.

**Locate everything by its text, never by a hard-coded row.** The only things that are safe to hard-code are the column letters within each section described above.

---

## 5. Output shape (`TeamWeek`)

The golden files in `fixtures/expected/` are the source of truth. Match them exactly: same keys, and `null` where the source shows `-`.

```ts
type WL = { w: number; l: number };

interface TeamWeek {
  season: string;            // "Fa26"
  week: number;              // 7 (issue week = match night)
  issueDate: string;         // "2026-09-23"
  issue: string;             // "JK951"
  team: { name: string; division: string; code: string }; // code "C6"
  standings: { rank: number; team: string; wins: number; losses: number; points: number }[];
  lastResult: null | { week: number; date: string; bye: true } | {
    week: number; date: string; opponentShort: string; home: boolean;
    score: { us: number; them: number };
    gamesWon: { singles301: number; singlesCricket: number; doublesCricket: number; doubles501: number };
    tiebreaker1001: "W" | "L" | null; allStarPoints: number;
    shortHanded: string | null; penalties: string | null;
  };
  thisWeek: null | { week: number; bye: true } | { week: number; home: boolean; opponent: string; venue: string };
  nextWeek: TeamWeek["thisWeek"];
  prediction: null | { featured: boolean; text: string };
  headline: string | null;
  players: {
    number: number; name: string;          // "Ian Lewis" (converted from "Lewis, Ian")
    singles: WL; doubles: WL; total: WL;
    singles301: WL; singlesCricket: WL; doublesCricket: WL; doubles501: WL; tiebreaker: WL;
    allStarPoints: number; gamesPlayed: number; aspAverage: number | null; matchesPlayed: number;
  }[];                                      // in newsletter order
  leaderboards: {
    singles: { rank: number; player: string; w: number; l: number; pct: number }[];            // our players only
    singlesPlusDoubles: { rank: number; player: string; w: number; l: number; pct: number }[];
    allStarAverage: { rank: number; player: string; asp: number; gamesPlayed: number; average: number }[];
  };
  hotDarts: { players: string[]; feat: string }[];   // e.g. { players: ["Steve Massey"], feat: "15-dart 301" }
  trophyDarts: { category: string; value: string; date: string | null; players: string[] }[];
  perfectThrows: string[];
}
```

Decimals in the golden files are rounded to 4 places (`aspAverage`, `pct`, `average`).

---

### Season schedule (hand-entered, not parsed)

The newsletter only ever lists weeks N and N+1 (Page 5), so the full season schedule comes from the owner once per season, as `data/{season}/schedule.json`. It is not part of `TeamWeek` and the golden files don't change.

```ts
interface SeasonSchedule {
  season: string;            // "Fa26"
  division: string;          // "C"
  weeks: ({ week: number; date: string; bye: true }
         | { week: number; date: string; home: boolean; opponent: string; venue: string;
             score?: { us: number; them: number } })[];   // hand-entered, for weeks with no parsed issue
  venues?: Record<string, { maps: string }>;    // no longer used: map links come from data/{season}/venues.json
  keyDates: { date: string; label: string }[];  // tournaments, banquet (from Page 4's calendar)
}
```

The venue is always the home team's bar. **Venue addresses (2026-11-05):** map links come from the league's own directory of host bars, "WHERE WE PLAY" on page 3 of a season's first issue. `src/parser/venues.ts` reads it into `data/{season}/venues.json` (written by `scripts/write.ts`; no phone numbers kept), and `src/parser/venueMatch.ts` matches every name page 5 prints (`Brass Tap 1&2`, `Amer. Legion F-V`) to exactly one bar: board numbers are dropped, a few shortenings are aliased, otherwise one name must start with the other. `npm run validate` fails on any venue that matches none or several. Links search the street address and town only (`3316 Capital Boulevard, Raleigh, NC`), never the bar's name, because names collide: the league's Brass Tap & Billiards (Capital Blvd) is not The Brass Tap beer bar downtown, and there are three Cleveland Draft Houses. Team pages show the address and the league's landmark under the venue. All 26 addresses were checked against OpenStreetMap on 2026-11-05 (22 exact; Cleveland Draft House found under its name; Mac's Tavern and Rally Point streets confirmed, no house numbers in OSM); the owner's tap-through checklist is the artifact "RDL Venue Check". Don't commit the captains' names or phone numbers from the printed schedule, because the repo and site are public.

Known facts for Fa26: C has 8 teams and no byes, and the regular season is 14 weeks (a double round robin), played on Wednesdays (week 1 = 2026-08-12, week 14 = 2026-11-11). Page 4 lists division tournaments on Nov 18 and Dec 2/9, and the banquet on Sat Dec 12.

**The current week follows the calendar (2026-11-06):** issue N's page 5 already lists week N+1, so the team page's match card, Opponent tab and the Fixtures "Next" row move on to next week's match the morning after match night (the visitor's own date), without waiting for the next newsletter (`buildFixtures(..., today)` in `model.ts`: the first fixture dated today or later, never before the issue's week). The night just played shows "Score to come" until the newsletter brings it. After the season's last night, the card and the lander's "Your team" line point at the next division tournament night from `keyDates` (`nextTournament`). How to merge: for weeks N and N+1, Page 5 wins over `schedule.json` if they disagree (reschedules). A result for a past week comes from the `lastResult` of the issue for week+1 in `data/`. Weeks with no parsed issue use the hand-entered `score`, if there is one (weeks 1 to 4 of Fa26 came from the owner and add up to the standings' 94 points). A parsed result always wins. To get full detail, drop older newsletters into `inbox/`.

---

## 6. What the page shows

**One scrolling page.** No tabs, routes or links to other pages. The most important information goes at the top. Every section is compact, and any empty section is hidden.

1. **Header:** the team's name, then one line: "C Division · Week 7", then a "Show team" dropdown of every team in the division (A to Z; ours marked "(us)"). Picking a team re-renders the whole page from that team's point of view and sets `?team=<slug>` so the link can be shared; Area 501 is the default and has no param. Other teams' 14-week schedules are worked out from the newsletters (`teamSchedule` in `model.ts`): page 5 fixtures and page 2 results, with uncovered weeks mirrored from half a season away (double round robin) and venues taken from each home team's bar. "Ian's pick" shows only for Area 501. Each team gets its own palette (`src/app/themes.css`, set by `data-team` on `<html>`): header, highlight, background tints and accent change, while win/loss and chart colors stay the same everywhere. The phone status bar color follows the header. Each team also gets a hand-drawn SVG mascot in its palette in place of the Area 501 alien (`src/app/TeamArt.tsx`). The date lives in the Tonight card.
1a. **Breaking news banner** (above the header, only when Page 2's column B marks the shown team `G`, sure to finish first; parsed as `standings[].clinched`): a broadcast-style red "Breaking" strip with the headline and record, points clear and weeks still to play. `C` (top two) and `D` (bottom two) get no banner (owner, 2026-11-05: clinched means first only). The strip is slim, full width and scrolls like a TV ticker (static under reduced motion). A hand-entered item in `data/news.json` (`{ season, week, team, headline, detail? }`) replaces the clinch news for that team in that issue week only, so it drops off when the next issue lands.
2. **Tonight:** opponent (full name), home or away, venue, the opponent's rank and record (join with standings), and the editor's prediction on one line. Below the venue, show two chalk-underlined text links (2026-11-05: app-styled buttons read as template UI): **Map (Apple)** (`https://maps.apple.com/?q=<maps>`) and **Map (Google)** (`https://www.google.com/maps/search/?api=1&query=<maps>`), with the query URL-encoded. No logos or pin icons. Use the `maps` value from `venues`, or the venue name plus ", Raleigh, NC" if the venue isn't listed. In the Fixtures list, each upcoming venue gets one link: Apple Maps on iOS, Google Maps everywhere else.
2a. **Scouting** (headed "This Week's Opponent (Week N)", with the opponent's name after it): tonight's opponent's players from the same issue's Page 10, best season record first: record, win %, last 3 weeks' W–L (the difference from the issue 3 weeks earlier; the column hides if that issue is missing), singles %, doubles % and matches. Season columns sit under a "Season" header and the 3-week W–L under its own header at the right end, so it's clear only that column is recent. Every column sorts. Players with no matches are left out. Plain table, no charts. Hidden on a bye.
4. **Standings:** the C table with our row highlighted and the gap to 2nd place ("8 pts clear"). A team sure to finish first (`G`) gets a "Clinched" pill after its name, with a key under the table ("Clinched means sure to finish 1st"; worked out from wins in `withClinchedFirst` when the newsletter hasn't marked it: no one else can reach the leader's wins); top-two (`C`) and bottom-two (`D`) get none. Once the season's last week is in, the first-place team's pill reads "Season champs" in every division (marked even if the newsletter didn't, `withChampion`) (no key under the table) and the Breaking strip stops (owner, 2026-11-17: "clinched" makes no sense after the season; "Champion" alone would clash with the bracket's tournament winner).
5. **Fixtures:** all 14 weeks in one compact list. Past weeks show W/L and the score where we have them, tonight is highlighted, and future weeks show the opponent, H/A and venue. This replaces a separate "next week" section. It starts collapsed to last week, this week and next week, with a big "Show all 14 weeks" button to expand it.
6. **Players:** folded by default behind a big "Show player stats" button, with a one-line summary (players, team W–L, win %). A wide table that scrolls sideways, with the player name pinned on the left. Columns are grouped Overall (W-L, win %), Singles (W-L, win %, 301, cricket), Doubles (W-L, win %, 501, cricket), All-star (points, average) and Played (games, matches). Every column sorts, and a team total row sits at the bottom. Label it "through week N-1". The captain gets a small "(C)" after their name, here and in the Opponent table: the newsletter always lists a team's captain first on page 10 (2026-11-20).
6a. **Division leaderboard:** folded behind "Show leaderboard". Every player in the division from the same issue's Page 10, with the same columns as Players and the team name under each player. A plain "Rank by" dropdown picks the category (overall, singles and doubles win %, each game type, all-star points per game or total, games played), and tapping a column heading works too. Shows the top 25, with "Show all N players" below. A checkbox, on by default, hides players with fewer than half the weeks' matches, so a 2–0 sub doesn't top the win % list. The selected team's players are highlighted.
7. **Performance chart:** folded by default behind a big "Show charts" button. A single card with two views, Compare first and selected by default. Keep it simple: the audience is older and not tech-savvy, so use big tap targets and plain words.
   - **Compare:** two stacked charts that share one set of player name buttons (newsletter order, each player keeps one color, Russell Riley alone picked to start). The first chart, "Win % each night", shows each week's own win %. The second, "Season win % so far", shows the season-to-date win %. Both have a faint dashed whole-team line. A player's week is the difference between consecutive issues' season totals, so weeks with no issue are gaps, not zeros; team weeks come from match scores. The name buttons show no numbers, so they can't be confused with either chart.
   - **Breakdown** (works from a single issue): a dropdown picks a player or "Whole team" (the sum of all players), then shows won and lost bars for singles 301, singles cricket, doubles cricket and doubles 501. A separate "Week by week" view and a rolling 3-week average were both tried and dropped.

   The chart is hand-rolled SVG with no chart library. It must be readable at phone width and have labeled axes. The build step needs a `data/{season}/index.json`, or a glob import, so the UI can load every week.
8. **Key dates:** tournaments and the banquet from `schedule.json`. Hide dates that have passed.

Keep it fast and plain: system fonts, no heavy UI kit, dark mode via `prefers-color-scheme`.

**Removed at the owner's request (2026-09-23):** the Bragging rights and From the newsletter sections. Also removed (2026-10-15): the 1001 tiebreaker everywhere on the page (too rarely played to be worth a column; the parser still extracts `tiebreaker` and `tiebreaker1001`), and the Last result card; last week's W/L and score still show in Fixtures, and the parser still extracts `lastResult`. The parser still extracts `leaderboards`, `hotDarts`, `trophyDarts`, `perfectThrows` and `headline`, so either can come back.

**Out of scope for v1 (superseded by section 10):** other divisions, other teams beyond the Scouting table, the Page 9 team comparison, venue addresses and maps, and the prose pages apart from our headline and prediction.

---

## 7. Tests

Write parser tests first. Deep-equal each fixture against its golden file:

```ts
expect(parse("fixtures/Fa26wk07.xlsx", TEAM)).toEqual(expected07);
expect(parse("fixtures/Fa26wk06.xlsx", TEAM)).toEqual(expected06);
```

Spot checks worth their own tests (they cover the tricky paths):
- wk07 `thisWeek` = home vs `Menace 2 Sobriety` at `The Flying Saucer`. `nextWeek` = away at `Brutha Ducks`, `Snooker's 1&2`.
- wk07 `lastResult` = away at `Pints`, 19-5, gamesWon 4/5/4/6, `tiebreaker1001` null.
- wk06 `lastResult` = away at `Hump'N`, 19-5. This result pair sits on rows 25 and 26, **not** alongside our standings row.
- wk07 prediction is featured (`Match #4`). wk06 prediction comes from the "remaining matches" list: `Area 501 16, Pints and Points 8`.
- wk07 standings: Area 501 6-0 with 94 pts. Menace 5-1 with 86.
- wk07 players: 10 rows. Ian Lewis is #61, total 19-2, ASP average 0.9286.
- Pg7 wk07: Jamie Bender has a blank rank cell, so his rank inherits 10.
- wk06 hotDarts: Steve Massey `15-dart 301` and `6.5 ASPs`. wk07 hotDarts: empty.
- trophyDarts in both weeks: `Fast Singles 301` 9 darts (Ian Lewis, 2026-08-12) and `Fast Doubles 501` 21 darts (Ian Lewis + Steve Massey, 2026-09-02).

`reference/ref_parse.py` produced the golden files (`python3 reference/ref_parse.py fixtures/Fa26wk07.xlsx`). If you change the output shape, regenerate both golden files the same way.

---

## Weekly routine (as built)

1. Download the new `FaNNwkNN.xlsx` from the newsletter post and put it in `inbox/`.
2. Current routine: the owner sends Claude the file each week. Claude puts it in `inbox/`, runs `npm run update` (which parses only files not in `data/manifest.json`), runs `npm run validate` and reads any new failures or warnings, checks the result, commits `inbox/` and `data/`, and pushes after the owner approves. Vercel rebuilds and publishes `raleighdarts.com`. If a file is pushed to `inbox/` without being parsed, the **Update data** workflow (`.github/workflows/update.yml`) parses it and commits `data/`, and Vercel rebuilds again.
3. Or run it locally with `npm run update && npm run dev`, then push.

There is no cron, because the league site blocks automated downloads (section 3). If fallback C gets us a stable link, add `scripts/fetch.ts` and a `schedule:` trigger to `update.yml`.

Commands: `npm test`, `npm run dev`, `npm run build`, `npm run parse -- <file.xlsx>` (re-parse even if already seen), `npm run update`, `npm run validate` (parse every `inbox/` file league-wide and cross-check it).

Code map: the parser is in `src/parser/` (one module per page, `index.ts` is the entry point). The page is in `src/app/`: `model.ts` holds the pure view logic and is tested, `data.ts` bundles `data/*/week-*.json` and `schedule.json` at build time, `App.tsx` builds the sections, and `Chart.tsx` draws the performance chart as hand-rolled SVG.

---

## 8. Build order for today

1. **Fetch spike** (section 3). Decide between a cron and a manual inbox. Don't block on it; everything below works from fixtures.
2. Scaffold: Vite + React + TS, Vitest, and SheetJS. Copy in the fixtures.
3. Parser, one page per module, test-first against the golden files: Page 2, then 5, then 10C (enough for the core page), then 6 to 8, then 3, then 1.
4. `npm run parse -- <file>` writes `data/{season}/week-NN.json` and `data/latest.json`.
5. UI reading `data/latest.json`, `data/{season}/schedule.json` and past weeks, per section 6.
6. Deploy workflow to Pages, then the update workflow (cron, `workflow_dispatch`, and push to `inbox/**`).

## 9. Later, not v1

- (Now in v1 as the Performance chart, section 6.)
- A team switcher, which only means changing the config.
- A short AI summary of the prose pages. This costs API money, so keep it optional.
- A match-day reminder (for example, a Wednesday afternoon message with tonight's opponent and venue).
- Edge cases not seen yet: the week 1 issue (no results yet), tournament and playoff weeks, forfeits, and unreported matches. For all of these, fail soft: `null` sections, never a crash.

---

## 10. League-wide redesign (started 2026-11-04)

The site is opening up to the whole league: every division, every team, from its own point of view. Decisions from the owner:

- The league-neutral domain is `raleighdarts.com` (2026-11-05); `area501.lol` redirects to it.
- A league lander at `/` that isn't tied to any team. Then division, team and player pages, still one SPA with real URLs (`/c`, `/c/area-501`, `/records`, `/player/...`; Vercel rewrites every path to `index.html`).
- The whole site looks like a pub darts chalkboard (decided 2026-11-04): green slate, a black site bar across the top of every page but the lander (small RDL logo going home, then the trail, e.g. C Division / Area 501; `SiteBar` in `App.tsx`; added 2026-11-05), chalk-textured titles in Cabin Sketch, body in Patrick Hand set large, areas ruled off with hand-drawn chalk lines instead of cards, wins ringed in chalk, losses in pink chalk. Dark in light and dark mode alike. **Superseded 2026-11-05:** there is now a light mode, a whiteboard written in dry-erase marker in "dartboard colours" (picked from four palettes, 2026-11-05): crisp white, black writing, grey for faded notes, and only a dartboard's two colours, green where the chalkboard uses yellow (you are here, the leader, tabs) and red for losses. Team names are black (no rainbow on white). A real black-and-cream dartboard with solid red and green rings, a white site bar written in black with a thin grey rule under it and the logo turned black (black until 2026-11-19, when the owner found it didn't match; the wide-screen lander's menu bar stays black), cards lifted with a faint shadow, no chalk grain, and a marker instead of the chalk stick writing the title. It starts dark for everyone (the owner's call, 2026-11-05, over following the phone); a Light/Dark toggle at the top right of the lander switches it and is remembered (`rdl.theme`; `src/app/theme.ts`). `index.html` sets `<html data-theme>` before first paint, so there's no flash. Every colour in `styles.css` is a token with a dark value on `:root` and a light value under `:root[data-theme="light"]`; team colours are `--c0`…`--c7` (`chalkFor` returns `var(--cN)`), player chart colours `--p0`…`--p9`. The phone's status bar takes the page's background colour (`syncStatusBar`). Each team writes in its own chalk colour, picked from its name (`chalkFor` in `src/app/ui.tsx`). **Since 2026-11-20 every team writes in plain chalk in dark mode too** (owner: the eight colours, hashed from names and often doubled up in a division, read as random): `--c0`…`--c7` are all `var(--chalk)`, and team names next to players (Records) are grey in both themes. `chalkFor` and the old colours (in a comment in `styles.css`) stay, so it can come back or be replaced by a planned set. The hand-drawn mascots and per-team palettes are retired. Avoid template tells: no all-caps labels, no "A · B · C" strings, no arrows on links.
- The RDL logo is `public/rdl-logo-512.png` everywhere (lander, site bar, desktop menu, opening screen, icons): the league's own 512px web logo, sent by the owner 2026-11-19, recoloured cream for the dark board. It replaced the 202px chalk-white copy from the newsletter workbook (which carried a ™; the league's file has none).
- The editor's prediction was removed everywhere on 2026-11-04 so the site would read as neutral; on 2026-11-05 the owner brought it back league-wide as "Kilt's pick" (Kilt is the newsletter's editor), on the division Matches tab only. `leaguePicks` (`src/parser/page5.ts`) reads page 5's "Predictions for the week" into `LeagueDivision.picks` for every one of the issue's matches (all 324 this season): featured write-ups keep the editor's text and a closing call (the last sentence, with the one before when the last is only a score; no call when one write-up covers several matches), and the "remaining matches" list becomes a score line in the standings' names ("12+" reads "wins the 1001"). No winner is read into the prose. Each card shows "Kilt's pick" along its bottom, a featured one opening to the whole write-up. `npm run validate` warns if a match has no pick. Each pick is one line (2026-11-18): the call is cut with "…" and "Read more" opens the whole write-up, so a week of cards fits the screen again (checked at 371x802 for every division).
- Personal records: each division's trophy darts (Page 3), Perfect Throws and Hot Darts, shown on division, team and player pages.
- Lander (2026-11-05, third pass, picked from five mockups): the only black page (the rest stay slate) so the chalk pops. RDL logo, chalk-written title, "Fall 2026, week 13 of 14", then "Last updated <date>" (the date comes from `data/updated.json`, which `scripts/write.ts` stamps whenever it writes data; `vite.config.ts` bakes it in as `__DATA_UPDATED__`), then the "Your team" shortcut and a quieter "Last looked at <team>" link. Then "Throw for your division": a dartboard drawn in chalk (SVG with a chalk-grain filter), one segment per division, A at the top, each segment a link to its division page. The board starts clean every visit: no segment is marked from last time, and on touch screens there is no hover highlight (it would stick after a tap). Tapping one throws a dart that sticks in that segment's treble (only the treble turns yellow), then the division page opens (straight there under reduced motion or with a modifier key). Everything down to the board fits the first screen with no scrolling (`.lander-fold`, one `svh` tall): the logo and headings scale with screen height and the board takes what is left, 230 to 440px; checked at 360x640 to 430x932 with both the "Your team" box and the "Last looked at" line showing (on screens under 700px tall the "Your team" label and the board hint drop out and the logo shrinks). If the top ever gets taller than the screen, the first block grows rather than overlapping what follows. At the bottom of the first screen a bobbing yellow chalk double arrow, "Search by name, and what's coming up", scrolls down to the search when tapped and fades once the page is scrolled (`MoreBelow`). Below the fold, a "Find your team" search box over every team in the league. Key dates ("Coming up") at the bottom. No leaders or clinch marks. **Wide screens (960px+, 2026-11-10, "an ESPN like version"):** a black menu bar across the top (small logo going home on the left, then A Division to H Division, under 1600px a faded "Division" then just the letters; then the team search, matches dropping down under it (`NavSearch`); at its right "Fall 2026, week 13 of 14" over "Updated <date>", then Light/Dark); under it last week's scores from every division in one strip that scrolls sideways, each score opening that division's Matches tab at that week; then three columns: on the left Your team, Last looked at and Coming up, pinned while the page scrolls (`.desk-rail`, its own copy; the phone's are hidden); in the middle the lead story (`TopStory`): a 16:9 photo frame (a "Photo to come" placeholder for now), then the headline, with that division's other stories and its scores that week; down the right every division's headlines. The newsletter doesn't rank stories, so the lead is the first story from the visitor's division (picked team, else last looked at), else the first story mentioning a clinch, else A's. A Hot darts list in the left column (the five rarest feats of the week) was tried and taken out the same day (owner, 2026-11-10); `rankHotDarts` and `featLabel` in `league.ts` stay, tested, for when it comes back. The phone's title block, dartboard, scroll arrow and "Add RDL to your phone" steps are left out on wide screens (owner, 2026-11-10: the menu bar does their jobs, and a computer isn't a phone). The menu bar, scores and headlines are `.desk-only` (hidden on phones), and the phone layout is unchanged (`.lander-head` is `display: contents` there). Checked at 1024 and 1520 wide, dark and light.
- Form tab (rebuilt 2026-11-05, `src/app/Chart.tsx`, numbers in `src/app/form.ts`): pick a player from a Player dropdown, Whole team last (a dropdown since 2026-11-19, matching "Compare with"; it was three buttons across) and a game (All games, Singles 301/Cricket, Doubles 501/Cricket). One line chart of their season-so-far win % in that game, one point per issue: each player plays about one game of each type a week, so a single week is just 0% or 100%, and the running season figure is the honest line; its slope is the form. A sentence above says it in words: Hot or Cold when the last 3 weeks' record is 15+ points better or worse than everything before (and at least 3 recent games), else Steady, or "not enough games to call it". A legend above the chart lists every line shown, drawn in its own colour and dash, with its latest win % (2026-11-19, owner: it wasn't clear which line was who). Toggles under the chart: Team average (on by default), Division's best (the highest win % in that game among regulars with at least half the busiest player's games), a 50% line, and Compare a player (anyone in the division). Division and league averages aren't offered: every game has a winner and a loser, so they're always 50%. The old Compare and Breakdown views are gone.
- Team page (2026-11-04; reworked 2026-11-05 to match the division page): black board like divisions; the team's name chalk-written and centred between ‹ › arrows to the teams either side in the standings (wrapping; the dropdown is gone), the week line, and one "This is my team" / "★ My team" toggle button under it. The match card is compact (who, their place and record, home or away at the venue, street and town, the two map links side by side; the landmark only on screens wider than 480px), so the tabs show on the first screen of every phone. On phones the Opponent table keeps Record, Win % and the last 3 weeks (Singles, Doubles and Matches drop, chosen in code so the column headings stay aligned), tonight's match, then tabs: Players | Form | Opponent | Fixtures (in that order since 2026-11-05; a Standings tab was dropped 2026-11-05: the division page has the same table, one tap away in the site bar). One tab at a time, folds open flat inside tabs, Fixtures lists all 14 weeks. Fixtures rows line up (2026-11-19, owner): the result is a fixed column, W/L badge then the score right-aligned, and each opponent's name stays on one line at the same size, full if it fits, else a hand-picked or page 2 short name (`TeamName` and `SHORT_NAMES` in `ui.tsx`, shared with the bracket). **Info tab (2026-11-19, last; first named Team, renamed Info the same day; `?tab=info`):** about the team rather than this week's game (`src/app/TeamInfo.tsx`): its home bar, photo first: the bar's front from Google Street View where Google has a clear one (2026-11-19, owner's call: screenshots taken in the browser, cropped only, credited "Image © Google, Street View, <capture date>" per Google's Geo Guidelines; `data/bar-photos.json` by directory name, files in `public/bars/`; all 26 Fa26 bars by the end of the day: 10 aimed automatically, the rest positioned by the owner in Street View one at a time while Claude took the shot, and two (Hot Shots, Natural Science) the owner's own photos, marked `"source": "own"` and shown with no credit line; a bar with no picture keeps a "Photo to come" frame; player photos, when back on, take the frame's place), then the directory name, address, landmark, map links, then the bar's own link and its menu, all four on one line, spread across and shrinking a little on narrow phones (owner, 2026-11-19; checked 320 to 430 wide with the longest set, Instagram plus Menu) (hand-kept in `data/bar-websites.json` by directory name: `sites` is the bar's own website, else its Facebook or Instagram page, labelled "Website", "Facebook", "Instagram" or "Yelp" by `siteLabel`; `menus` its food menu, own site or Toast; read off each bar's Google Maps listing and checked to load, 2026-11-19: all 26 with a link, 17 with a menu (the other nine have no food or no menu online); a test checks every name is a directory bar. Menu pictures from Yelp or Google Images aren't copied onto the site: customers own those, and Yelp's terms forbid reuse; a menu photo the owner takes himself could join the bar's front picture later) and home nights still to come (`homeBar`: the bar its home fixtures name most); this season (place, record, "Season champs", points, and where it is in the tournament, from `tournamentMatch`); and its Top Players: the best three in each game (Singles 301, Singles Cricket, Doubles 501, Doubles Cricket) by win %, among players with at least half the busiest player's games in it (`topPlayers`), then All-Star Points Per Game (`topAllStars`, same half-the-games rule; it was a season total for a few minutes first), one board under another on phones. Each row reads place, name, record ("1st  Ian Lewis  12–1"); the same record or average shares a place and the next skips (1st, 2nd, 2nd), and a tie for 3rd shows everyone tied (`ranked`). The tab's headings and board titles are in title case (Home Bar, This Season, Top Players; owner, 2026-11-19). (Trophy darts, perfect throws and hot darts were there first and taken out the same day, owner: noise; the division's Records tab has them.) No captain contact details (public site; owner agreed 2026-11-19). Division history waits for older seasons' data. `?tab=` keeps the tab in the link. The division leaderboard lives on the division page's Players tab (rebuilt 2026-11-19, owner: "the most important tab, but the least aesthetically pleasing and navigable"; `PlayerBoard.tsx`): category chips (Overall, Singles, Doubles, 301, 501, Singles cricket, Doubles cricket, All-star; two rows on a phone) pick what it ranks by, the list is four columns that never scroll sideways (place, player with team under, W–L or all-star points, win % or points per game with a bar behind), the same record shares a place, a "Regulars only" switch (on) hides anyone with under half the busiest player's games in that category, top 25 then "Show all", the picked team striped, and tapping a player opens their whole line under the row (every category's W–L and win %, all-star points and average, games, matches, team link). The old wide table, "Rank by" dropdown and three games filters are gone. Next ideas: player and team search, a swipeable "Leaders" strip, player pages from the opened line.
- Division page (2026-11-05, reworked same day from mockups: D2's look with D4's tabs): black like the lander (team pages stay slate). Header: the title and week line centred between two round chalk arrows to the previous and next division, wrapping round (H's next is A); the chalk that writes the title is put away once it's done so it doesn't sit on the arrow. (Replaced the neighbouring-letter buttons, 2026-11-05.) A team picked with "This is my team" is marked wherever it appears on the page (its ladder row, its match card, its bracket line) by a yellow stripe down the row's left edge and a faint tint (just the tint on the leader, already ringed in yellow). It was a star after the name until 2026-11-19, when it clipped "Area 501" in the bracket on an iPhone 13 (owner): the stripe takes no width from the name. The "Next" strip that once sat over the tabs was dropped (2026-11-05): it repeated the Matches tab, hid itself there (so the page jumped), and silently followed the picked team. Tabs: Standings | Matches | Players | Records (`?tab=`, ids `standings`, `matches`, `leaderboard`, `records`; same `Tabs` component as team pages, `src/app/Tabs.tsx`). Under the division's title is only the week pill (below), and a team page's line gives its place, "2nd in C Division" (from the latest standings; 2026-11-19) (2026-11-18, owner: a results date there showed on every tab but only described Standings). Standings opens with a short label saying which results the table is from: "Through week 12 of 14" ("Through week 14 of 14" once the season is done; 2026-11-18, owner: a nugget, not prose, worded like the Players tab's "Through week N"; the "Tap a team to see its page" hint went with it; `resultsLabel`/`isFinal` in `league.ts`). After the season the lander reads "Final standings" too. **Week pill (2026-11-18):** a yellow pill under each division's title shows the league's current match night, the same for every division: "Week 13 of 14" (", tonight" on the night), then during the tournament the next round from the bracket ("Quarterfinals, Nov 18", "Quarterfinals tonight"); nothing once the season is over (`currentWeek` in `league.ts`). Division pages only (team pages' match card already says it); it sat in the site bar for an hour first and was moved out at the owner's request, then the standings (`Ladder`), laid out like the Players list since 2026-11-20 (owner: it didn't sit with the other tabs, the numbers too big): a small "# / Team / W–L / Pts" heading row, then place, team (in its chalk colour, bold, shrinking to one line), W–L and points in aligned columns at the Players list's sizes, rows 54px; the leader has a light wash with its place in the accent colour and its clinch mark ("Season champs") on a line under its name (the old big ringed leader row and stacked "224 pts" are gone). Tapping a team opens its season under its row (2026-11-20, owner; `TeamFormStrip`, numbers from `teamForm` in `league.ts`): one small card a week, oldest on the left, in a strip that scrolls sideways and opens on the newest week (week, W/L badge and score, "vs"/"at" the opponent, "On the 1001", forfeit, bye), then a "Team page" link; one team open at a time, a chevron at the row's right. No "points clear" note (owner, 2026-11-18: the table shows it, and points don't rank teams). Standings are ordered by the newsletter's rank (wins first), so the leader can have fewer points than second. **Kilt's headlines (2026-11-06):** page 1's RDL Headlines line for the division (parsed for every division as `LeagueDivision.headline`), one story a line (split on the newsletter's semicolons), sits under the Standings ladder for the week just played. (It also topped every played week on Matches until 2026-11-18, when the owner took it off; Kilt's picks stay on the match cards.) **Teams in Kilt's prose are links (2026-11-11):** in the headlines, the title race and the lander's top story and headlines, each team he names links to its team page, in his words ("Menace", "the Kids") and the team's chalk colour, underlined so it reads as tappable, with the full name as the link's title; only a team's first mention in a paragraph or story is linked. `teamMentions` (`src/app/league.ts`) matches any run of words from a standings name that starts with a capital and fits one team in the division (longest first; a bare number like 501 is the game; ordinary words like Point or Darts only count inside a longer run), plus a hand-kept `NICKNAMES` list (Cheapies, Niners, Sofa, Sharks, …); `TeamText` renders it. A new nickname shows as plain text until added there. Division and team page footers end with "Read the full newsletter", linking the league's archive (`NEWSLETTER_URL` in `ui.tsx`). Records (reworked 2026-11-06, "it just blends together"; reordered and Hot darts made plain 2026-11-19, owner: it looked "too AI") is three boards: **Trophy Darts** first, "Best this season", each category a heading in the accent colour and in the newsletter's capitals ("High In", "Fast Singles 301") with its value at the right of the same line and the holders (team in its chalk colour) and date under it (2026-11-20, owner: the category was hard to find; board titles in title case too); then last week's **Hot darts**, "week N", in the same plain style, the feat big on the left in title case ("15-Dart 301"; `titleFeat` in `league.ts`, 2026-11-20) and everyone who threw it beside (the yellow ring and chalk star are gone); then **Perfect throws**, "this season", each kind counted in chalk tally marks, then who threw them (×N for repeats). On phones a name and its team share one line. The title is chalk-written on as the page opens, like the lander's (`PageHead chalk`). Standings and Matches fit the first screen without scrolling (checked 360x640 to 430x932, 7- and 8-team divisions): the standings fit at 54px a row, and match cards do the same and are drawn 20% smaller than the shared card styles (2026-11-18, owner; `--k`, rows 24 to 38px, counting each card's strip and one-line pick; on screens up to 900px tall, which is most phones, the strip slims, rows tighten and the date note drops). Matches opens on the next match night still to come (the week just played has no scores until the next newsletter). Players and Records scroll. Matches shows every week of the season, one at a time: big ‹ › buttons (drawn chevrons, centred) either side of a plain week dropdown, opening on this week, `?week=` in the link (`divisionRounds` in `league.ts`: played weeks from page 2 of the following issue, later weeks from the newest page 5 that lists them, dates from `schedule.json`). Each match is a scoreboard card (decided 2026-11-05, "more professional and sports looking"): a dark panel on the slate, in the same handwriting as the rest of the site (the system sans and two-letter monogram crests were dropped the same day as AI-template tells), a row per team with its current place as a small faded number, its W–L small after the name on the same line (2026-11-18, more compact), and the score with ◂ by the winner; the loser is dimmed. A strip along the top says Final, the date for upcoming matches, or Bye, with the venue or "Won on the 1001" on the right; a forfeit note runs along the bottom. Team names always stay on one line: `FitName` shrinks a long name's text just enough to fit (floor 11px). No start times: we don't have them.
- Your team (decided 2026-11-05): no logins, nothing sent anywhere. Two things live in the browser's local storage (`src/app/myTeam.ts`): the team picked with the "This is my team" button on a team page (`rdl.pickedTeam`, changes only when the visitor says so, with a "Not my team" undo), and the team page looked at last (`rdl.lastTeam`, updated on every team page). The lander shows the pick as the "Your team" card (name, "★ Your team" on the same line, "Next: Nov 11, away at …" (the following week once this issue's match night has passed), and on taller screens, on one line, "Change it on any team's page." (2026-11-19, owner: one line; "You picked this team." went, the "★ Your team" label already says it)) and the last-looked-at team as a small link, unless it's the same team. The old `rdl.myTeam` key (last opened, shown as "Your team" before this) carries over as last looked at, never as a pick. Known limit: iPhone Safari can clear site storage after 7 days without a visit; adding the site to the home screen avoids that.
- Page view counter (2026-11-10, the owner's call: shown to everyone, one total for the whole site): "312 page views this week, 12,408 all time" on one line, small, at the very bottom of the lander on phones and under Coming up in the desktop left column, with "Unofficial. From the RDL "Tons of Newsletter"." under it (2026-11-20: that line is on the lander only; division and team footers keep just "Read the full newsletter"). This week is the last 7 days, rolling, counted per Raleigh calendar day in `rdl:views:day:YYYY-MM-DD` (kept 9 days) and summed with MGET; it started from zero on 2026-11-20. Every page opened counts once (new address; switching tabs doesn't). `src/app/views.ts` posts to `/api/views`, a Vercel function (`api/views.ts`) that runs `INCR rdl:views` (and today's day key) on Upstash Redis through its REST API (no npm package), using the `KV_REST_API_URL`/`KV_REST_API_TOKEN` (or `UPSTASH_REDIS_REST_*`) env vars the Vercel Marketplace integration sets. Only the number travels: no cookies, no ids. Without the database it answers 503 and the page shows no count. `vercel.json`'s rewrite skips `api/`. On `npm run dev` a stand-in in `vite.config.ts` counts in memory from 1,000. Bots count too; it's a rough figure.
- Bar photos sent in by players (**switched off 2026-11-16** by `PHOTOS_ON = false` in `src/photos/core.ts`: no photo square, API answers 503; flip it to bring them back) (2026-11-11, Ian's call over Google photos, which can't be reused without the paid Places API): no accounts. On a team page's match card a small square sits beside the address: the bar's newest approved photo (tap: shown big with "Photo by <name>", "Send another", "Report this photo"), or a dashed "Add a photo" box opening the send form (photo, this week's photo word, optional first name for the credit, a required "I took this photo, and the RDL site may show it" tick, a hidden bot trap). The photo word is the newest issue's code from page 1 ("JK958"; last week's also works), so only people with the newsletter can send; it's a speed bump, not security (the newsletter and the repo are public), which is why the issue code no longer shows in page footers. Every photo waits for Ian's approval at `/admin/photos` (not linked; passphrase `PHOTO_ADMIN_PASSPHRASE` on Vercel, kept per browser tab). The browser shrinks photos to 1600px JPEG before sending, which also drops the camera's location data. Limits: 5 sends per sender an hour (hashed address, counted in Redis), 4 MB. Code: rules `src/photos/core.ts`, handler `src/photos/server.ts` (shared by `api/photos.ts` and the `npm run dev` stand-in in `vite.config.ts`, which keeps photos in memory with passphrase "dev"), storage `src/photos/store.ts` (Redis keys listed there), page side `src/app/photos.ts`, `BarPhoto.tsx`, `AdminPhotos.tsx`. Files go to Vercel Blob (`BLOB_READ_WRITE_TOKEN`), records to the same Upstash Redis as the counter (`api/_redis.ts`). `scripts/write.ts` writes `data/photo-check.json` (photo words and the season's bar keys). Without Redis or Blob the function answers 503 and no photo square shows at all. Relative imports reachable from `api/` use `.js` extensions (ES modules on Vercel).
- **Type (2026-11-16, "sports page", picked from six pairings in the artifact "RDL Font Pairings"):** Barlow Condensed for headings and names, Barlow for body text (`@fontsource`, imported in `main.tsx`). The CSS tokens keep their old names: `--sketch` is the display face, `--hand` the body face. Replaces Cabin Sketch and Patrick Hand.
- **Tournament bracket (2026-11-16):** the regular season's last two issues print every division's bracket ("DIVISIONAL TOURNAMENT SCHEDULE", page 6 in wk13, page 7 in wk14): quarterfinals 11/18, semifinals 12/2, final 12/9, seeds 1v8 (or 1 v bye in odd-sized divisions), 4v5, 3v6, 2v7, and a bar for every match (the newsletter's `*`, a third board may be free, is dropped on the page). `src/parser/bracket.ts` reads it into `LeagueDivision.bracket` (cells mean different things by where they sit between the slot rows; see the file's comment). The division page's Bracket tab (`BracketBoard` in `DivisionPage.tsx`, layout from `bracketView` in `league.ts`) opens with three hyphen-bulleted notes, "Matches start at 7:00 pm.", "Each match is best of three." and "Matches end when one team reaches 13 points." (owner, 2026-11-19), then shows the whole draw left to right with joining lines, each team by its full name where it fits its box on one line, else the first that fits of a few hand-picked names (`SHORT_NAMES` in `ui.tsx`, for teams whose page 2 short name reads badly, like "the Point?" or "Calm", or that have none; 2026-11-18) and then page 2's short name (`TeamName`, measured in the page's lettering; owner, 2026-11-17); it is the first tab once the schedule's last regular night has passed, else the last. Seeds the newsletter hasn't placed show, faded, the team in that place in the latest standings (no note under the bracket explains it: owner, 2026-11-16); undecided later lines list the seeds that can still get there ("Seed 1, 8, 5 or 4"). Hand-entered `data/{season}/bracket.json` (`BracketFile`, merged by `withBracketFile` in `league.ts`) wins over the newsletter: per division `seeds` (index 0 = seed 1, null for the bye), then `quarterfinals`/`semifinals` winners in bracket order (top to bottom) and `final`, each a standings name (a test checks). Fa26's final seeds came from the league's quarterfinals bracket sheet the owner sent on 2026-11-16, which says seeds can no longer change. A bye's partner goes through automatically. Enter each round's winners there as the owner sends them (quarterfinals entered 2026-11-19 from the league's updated sheet, semifinals 2026-12-03 from its finals sheet). A bar changed after the newsletter printed it goes in that division's `venues` (`{ semifinals: [..], final }`, null keeps the printed one): B's second semifinal and final swapped, American Legion-FV and Backstage Pub. A test checks each winner played in that game. Scores go in `scores` (`{ quarterfinals: [..], semifinals: [..], final }`), as the sheet prints them, winner first: `"13-3"`, `"12+-12"` (won on the 1001), `"forfeit"`, null for a bye (`parseBracketScore`). Each line shows its games won after the name, and the loser's name is struck through, thick, in the loss colour (W and L badges were tried the same day and dropped, owner: they took room; screen readers still hear "went through" or "knocked out"); a forfeit or a 1001 is said in words on the bar strip ("Forfeit", "Won on the 1001"), wrapping under the bar when both don't fit. The quarterfinal column is wider than the others to make room (checked at 390 wide: "Area 501" and "Still Hump'N" whole). After the regular season, the team page's match card and the lander's "Your team" line name the team's next bracket game (`tournamentMatch` in `league.ts`, 2026-11-17): date, opponent (or "Seed 3 or 6" until decided) with its place and record, then "Quarterfinal, seed 1 v 8, 7:00 pm", then the bar with address and map links; the lander's "Your team" box says it on two lines, "Next: Nov 18" then "Quarterfinal vs Still Hump'N" (2026-11-17, owner: not one sentence), with the opponent a link to its team page in its chalk, underlined (the box's own link is the team name, stretched over the box; regular-season weeks read "Away at"/"Home to" the same way). There is no home or away. Certain facts only (2026-11-19, owner: no "if they win"): once a round's night has passed and its winner isn't entered, the card says "Awaiting result of" over "Quarterfinal vs Still Hump'N", then "Semifinals are Wed, Dec 2" (the Info tab: "Awaiting result of quarterfinal vs Still Hump'N"; 2026-11-19, owner: "Last match … result to come" was confusing), with no next opponent or bar (the lander: "Awaiting result of" then "Quarterfinal vs Still Hump'N", no date; owner, 2026-11-19: "Last: Nov 18" was confusing). Once the winner is entered it moves on to the next game, or says "Out in the quarterfinals, beaten by …", or "C Division champions" (`TournamentState`). A team with a bye whose next opponent is still being decided lists both ("vs Wing & A Plaque or Son of a Beach"), since its own game is certain. They fall back to the tournament night from `keyDates` only when the team isn't in the bracket.
- **Season wrap-up (2026-12-22):** once every final's winner is in `bracket.json` (`allFinals` in `league.ts`), the finals take over the lander: on phones a "Fall 2026 champions" list between the team search and Coming up; on wide screens a Finals strip in place of the week's scores, and Kilt's tournament write-ups as the lead story and headlines. The Bracket tab opens with who won the final and Kilt's write-up in place of the three how-it-works notes. A champion's team page and "Your team" box say who they beat. With `season-end.json`, the Records tab starts with Season Awards (best singles record and all-star points average, the women's ones, Kilt's MVP), then Who Beat the Best, and ends with the tournament's Perfect Throws and Kilt's Team of the Season, each with Share and Copy buttons. The two "other tournament hot darts" and the winning-team photos in the newsletter aren't shown.
- **Honors and league-wide stats (2026-12-22):** "all-star" on the site always means the **points** ("All-star points"); the editor's "all-star team picks" are shown as "Kilt's Team of the Season" (`teamOfSeason` in `season-end.json`; owner's wording), and a render test keeps the two apart. `playerHonors` (`src/app/honors.ts`) lists what a player won in one season (team of the season, MVP, awards, trophy darts, perfect throws), each with its season and kind, so future player profile pages can count them across seasons ("Team of the Season" ×5; the owner's goal). It matches on name and team together, because two Mike Joneses play (A and G). Player numbers can't link seasons: names will have to, with unclear ones confirmed by the owner. Honors show in a player's opened line and in Season Honors on the team's Info tab, never beside names in the ranked list. The Info tab also has Team Stats (`src/app/teamStats.ts`: overall, singles, doubles, all-star points per game, each with its place in the division and league; a doubles game counts once for the team's doubles but for both partners overall, as the newsletter does). `/leaders` (`LeadersPage.tsx`, linked from the lander and each division's Players tab) is the `PlayerBoard` for the whole league, with "regulars" judged within each player's own division. Page 6's "players who beat the singles %-age winners" is `beatTheBest`. `npm run validate` checks our figures against the printed tables on pages 26 to 31. Left out: 1001 tiebreakers and all-time league records (not asked for yet).
- **Sharing (2026-11-20/21, owner):** Standings, Matches (one week's cards), the Players top 10 and each opened player line, a team's Players list (with its total), and each Records board (Trophy Darts, Hot Darts, Perfect Throws) have a Share and a Copy button at their top right (`src/app/Share.tsx`). They share a picture, not a screenshot: a tidy card (logo, title, a detail line, the plain table, raleighdarts.com) drawn off screen at 420px, always on the dark board (`.board-dark` carries the dark tokens), turned into a PNG with `modern-screenshot`. The picture is made once the buttons come on screen (iPhone Safari refuses the share sheet after a long wait) and redrawn when `version` changes. Copy puts the picture on the clipboard ("Copied to clipboard" and a tick for 2s), or downloads it where a browser can't. Pictures are sent alone: WhatsApp drops a picture sent with text. The team page's match card shares **text** instead (`TextShareButtons`, no title, trimmed): who, date, bar and address, then one Google Maps link written readably (`readableMapsUrls`: `+` for spaces, plain commas; Apple's link was dropped from the message, owner 2026-11-20).
- **Team page header (2026-11-20):** left-aligned: "‹ C Division standings" above the name, then "2nd in C Division" with the division underlined as a link to its Standings tab, and "This is my team". The ‹ › arrows to the teams either side are gone (owner: they read as a back button). **Match card (2026-11-21):** the same seven lines in the league and the tournament: "Next match" with the date (no weekday, "Tonight" on the night; "7:00 pm" in the tournament, none in the league, where we have no start times) and the share buttons; then "Week 13 of 14" or "Tournament Semifinal"; the opponent; "Home at"/"Away at"/"At" the bar; the address; the map links. The opponent's place is on the Opponent tab. In the division standings the team name links to its team page while the rest of the row opens its week-by-week strip. The team page's Players tab is the division's `PlayerBoard` for that team (chips, four columns, tap for the whole line, (C), a Team total row of everyone); "Regulars only (>50% games played)" (more than half the busiest player's games in that category, on by default; owner, 2026-11-21) sits beside the share buttons on one line, its note hidden under 360px wide, and the "Tap a player" hint ends the "Through week N" line. Players rank by win % first, wins only breaking ties (it was the other way round by mistake until 2026-11-20).
- **RDL scorer link (2026-12-21, owner):** the league's own scorer, a separate app and Vercel project (repo `dart-scorer`) at https://scorer.raleighdarts.com, is linked from every page (`ScorerLink` in `src/app/ScorerLink.tsx`, opens in the same tab): on phones a yellow "Scorer" pill in the lander's top left corner, the Light/Dark switch's twin (it costs the first screen no height); on wide screens a "Scorer" button in the menu bar before the week ("Launch the scorer" from 1920px), with the division letters never shrinking and the team search giving way (checked 960 to 2400, nothing overlaps); and a short "Scorer" in every other page's site bar before the Light/Dark icon (icon only under 380px). Green in light mode, except in the always-black wide menu bar.
- The site bar (logo and trail) stays fixed at the top while the page scrolls, on every page but the lander (2026-11-05). Its right end has the light/dark switch, icon only (a sun on the chalkboard, a moon on the whiteboard; `ThemeToggle compact` in `src/app/ThemeToggle.tsx`, shared with the lander's worded one; owner, 2026-11-19), and the trail shortens with "…" to make room (checked 320 to 390 wide with "Dirty Darts (Done Dirt Cheap)"). If logins come, the account button goes at the far right and the switch moves left of it or into the account menu.
- Pages never move sideways (2026-11-05): `html, body { overflow-x: clip }` (hidden as a fallback) and no sideways overscroll. Checked 14 pages at 320 and 360px: nothing wider than the screen at rest, and the dart throw can't push it either. Wide tables still scroll inside their own `.scroll-x` boxes; pinch-zoom is left alone for people who need it.
- Tabs never scroll sideways on a phone (2026-11-05): they share the row's width and their lettering shrinks with the screen; with five tabs (team pages) the spacing tightens too (`data-count` on `.tab-row`). Checked 320 to 430px wide.
- Add to home screen (2026-11-05, reworked same day): "Add RDL to your phone" at the very bottom of the lander, below Coming up, on every device: a two-column table, iPhone and Android, three numbered steps each with the button to tap drawn in (Share, the three-dot menu, the plus-in-a-square). The visitor's own phone's column is marked "your phone"; on Android, when Chrome offers it, an "Add it now" button opens the install prompt (`src/app/install.ts`). Hidden once RDL runs from the home screen. No service worker, on purpose: nothing gets cached, so the data is never stale.
- Opening screen (2026-11-19, owner): when RDL is opened from the home-screen icon, the logo shows centred on black (white with the logo turned black in light mode) fading in as it drifts down, grows and turns a little to settle like a dart landing (1.8s), then held to 2.8s; then, on the lander, it shrinks and glides up into the small logo's exact place over 1.4s (both doubled the same day, owner: slower) while the backdrop fades, so it reads as one logo settling in (owner, 2026-11-19; checked: it lands on `.board-logo`'s position and size), and elsewhere, on wide screens or with reduced motion, it just fades; never held past 5.5s, once per visit; the lander's chalk-written title waits until the logo has landed (`splashGone` in `ChalkTitle.tsx`) (`rdl.splashed` in session storage), and never in a normal browser tab. All in `index.html` (inline style and script, so it paints before the app loads). Add `?splash` to any address to preview it. The opening screen and the lander's logo use `public/rdl-logo-512.png`: the league's own 512px web logo (black with a white outline, sent by the owner 2026-11-19), recoloured cream with the outline turned black so it vanishes on the dark board (light mode's invert filter turns it back into the original). It has no ™.
- Icons (2026-11-05; redone 2026-11-19 from the league's 512px logo, same layout and backgrounds): favicon, apple-touch and PWA icons are the cream RDL logo on black. The web manifest is named Raleigh Dart League / RDL. A phone that already has RDL on its home screen keeps the old icon until it's removed and added again.
- Alternate rows carry a faint chalk stripe everywhere.
- Player pages are in scope: season line, rank in division, week-by-week form, honors (records, perfect throws, hot darts), game breakdown.

Phases: 1. league data model, records parser, validator (done). 2. routing and nav (lander, division, team pages). 3. records page and badges. 4. redesign pass. 5. player pages. 6. remove the old per-team files and parsers once nothing reads them.

### League data (`src/parser/league.ts`)

`parseLeague(workbook)` gives one `LeagueWeek` per issue, written as `data/{season}/league-week-NN.json` (compact, about 30 KB gzipped). Each fact is stored once: per division the standings, page 2 results (both sides of every match), page 5 rounds for weeks N and N+1, page 10 teams and players, trophy-dart records and hot darts, plus the league-wide Perfect Throws. `teamWeekOf(league, team)` derives the old `TeamWeek` shape (tests check it against the team parser for every C team).

Newsletter facts learned from all 13 Fa26 issues (the validator checks these):

- Team names are shortened differently on every page (`Element`, `Inflation. Element`, `…Element (10/21)`, `Projetile`, `We're Sexy / Throw It`). `resolveTeam` (`src/parser/resolve.ts`) tries exact, whole-word, word-prefix, then letters-in-order, and gives up if more than one team fits. Page 10 capitalization can drift from the standings (`Wing & a Plaque`); the standings name wins.
- Divisions with an odd team count have a bye every week (A, B, E, F, G in Fa26).
- Player numbers are unique within a division only, so a player's id is division + number. Page 10 can include quoted nicknames (`Denny "Wood" Williams`); `playerKey` strips them for matching.
- Page 2 standings marks: column B holds `C` (clinched top two) and `D` (bottom two), and those rows drop their rank (ranked by position unless wins and points both tie the row above; the tournament issue's F has 1st and 2nd level on points, 8-4 and 7-5). The division champion's `G` sits in column E, not B (wk13 on; all eight divisions in the tournament issue). Until 2026-11-17 the parser read B only, so the site worked clinches out from wins.
- A 12-12 match is decided by the 1001 tiebreaker (page 2 column Q). Wk5 D has page 2's tiebreaker disagreeing with the standings: a newsletter error, reported as a warning.
- Forfeits and missing scoresheets replace the game counts with a note across both rows (`(match` / `forfeited)`, `(scoresheet not received` / `by press time)`). Scores are then null (missing) or 0/16 (forfeit). The late points show up in a later issue's standings, sometimes in pieces.
- The season's last issue (Fa26 wk14) flips page 5: column A holds "title possibilities" prose, this week's matches sit on the right (H1 `THIS WEEK'S MATCHES (Week 14) - end of regular season`), there is no next week, and the predictions header drops to A45 while column H's prediction text starts right under the match list (row 35). `matchSides` picks sides by header text. The title possibilities are parsed per division as `LeagueDivision.titleRace` (`titleRaces` in `page5.ts`; absent in other issues) and shown as "Title race, going into week N" under the Standings ladder, before Kilt's headlines (2026-11-11; dropped from the Matches tab 2026-11-16, owner: once is enough). Week 14 D's "remaining matches" list leaves out Nine Lives @ One Armed Bandits.
- The tournament issue (`Fa26trny.xlsx`, 2026-11-17) is one edition for all three tournament nights. Its sheets are named week 15 (`Fa26-Wk15-Pg1`). Page 1's issue line runs onto B3 (`tournament weeks #15/16/17, Wednesdays, November 18, and` / `Dec. 2 & 9, 2026   Issue #JK959`), and `issueInfo` takes the first night as its date. Page 2 has the final standings and week 14's results. Page 5 is the "Where we play" bar list, with no matches or picks. Page 6 has the brackets. Pages 8 and 9 hold four leaderboards, two per sheet, so `findLeaderboard` finds each one by its column C heading. (From week 12 on the pages had already moved, and weeks 12 to 14 had wrong team leaderboards until 2026-11-17.) The site shows "tournaments" in place of "week 15 of 14" (`weekLabel`). The render tests use the newest regular-season issue, and the tournament issue gets its own block. Typos in it: results say `Shartk Shooters` (`resolveTeam` now allows one stray letter in names of 8+ letters), and an A hot dart puts the team in the feat cell (`Element        8m (trip,trip,Dbull)`).
- The banquet issue (`Fa26banq.xlsx`, 2026-12-22) is the season's last newsletter, and isn't a week. Its sheets are named `Fa26-Banq-Pg1` to `Pg40` and laid out unlike a weekly issue's, so `src/parser/banquet.ts` finds each page by its text and writes `data/{season}/season-end.json` (`SeasonEnd` in `types.ts`): each final's winner, score and Kilt's write-up (page 1), the season awards (page 6), Kilt's MVPs and all-stars (page 9), the final trophy darts and perfect throws, the tournament's perfect throws (page 5), and the final player stats (pages 32 to 39). `withSeasonEnd` (`league.ts`) lays the stats, trophy darts and perfect throws over the newest issue when the season loads, because they carry corrections (G's Ton-51 out is Chris Mincey's, not Parker Stark's). Phone numbers and emails on its pages are never read. `npm run validate` checks it against the last weekly issue and checks every game in `bracket.json` against its results page (read with the bracket parser: scores sit where the bars were). It still needs the finals entered in `bracket.json` by hand, and next season's dates in `schedule.json`'s `keyDates`, labelled "Spring 2027 …" so `nextTournament` skips them.
- A make-up match on page 5 is a single cell: `Still Hump'N @ Darty Little Secrets   (Aug. 30th, Brass Tap 5&6)`.
- Page 3 records: tied holders stack in one column, each with its own date on the team line. Team names and pairs wrap across lines. A record holder can be a sub from another division. The value line can wrap (`Ton-12 (twice! -` / `8/19/26 & 9/16/26)`).
- Page 3 hot darts flow through three column groups under `"X" Division` headers. Doubles and team names wrap. Whole-team feats look like `Jonesing for Mugs (Mike J., ...)`. The editor's notes sit in the same columns.
- Perfect Throws: sections (`9-Marks`, `Ton-80s`, `6-Bulls`) flow down one column into the next; a long entry wraps onto the next row a few columns to the right.
