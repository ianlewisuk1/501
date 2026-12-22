/**
 * npm run validate [-- files...]: parse every newsletter league-wide and cross-check it.
 * Defaults to every .xlsx in inbox/. Exits 1 if any check fails.
 *
 * Within an issue: names resolve to a standings team, every team plays or byes exactly once,
 * match games add up. Across issues: standings move by exactly last week's result, page 5's
 * "next week" agrees with the following issue's "this week", and player numbers keep their names.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { isBanquetIssue, parseBanquet, printedLeaders } from "../src/parser/banquet";
import { parseLeague } from "../src/parser/league";
import { playerKey } from "../src/parser/names";
import { loadWorkbook } from "../src/parser/workbook";
import { parseVenueDirectory } from "../src/parser/venues";
import { resolveVenue, type Venue } from "../src/parser/venueMatch";
import type { BracketFile } from "../src/app/league";
import { teamStats } from "../src/app/teamStats";
import type { LeagueWeek, Round, WL } from "../src/parser/types";

const files = process.argv.slice(2).length
  ? process.argv.slice(2)
  : readdirSync("inbox").filter((f) => f.endsWith(".xlsx")).sort().map((f) => join("inbox", f));

const problems: string[] = [];
const warnings: string[] = [];
const fail = (where: string, msg: string) => problems.push(`${where}: ${msg}`);
const warn = (where: string, msg: string) => warnings.push(`${where}: ${msg}`);

const all = files.map((f) => loadWorkbook(f));
const books = all.filter((wb) => !isBanquetIssue(wb));
const issues: LeagueWeek[] = books.map((wb) => parseLeague(wb)).sort((a, b) => a.issueDate.localeCompare(b.issueDate));
// The league's directory of host bars (a season's first issue prints it): every venue must match exactly one.
const directory: Venue[] | null = books.map((wb) => parseVenueDirectory(wb)).find((d) => d) ?? null;
if (!directory) warn("venues", "no issue here has the WHERE WE PLAY directory, so venues can't be checked");
else {
  for (const v of directory) {
    if (!/^\d+\s/.test(v.street)) fail("venues", `${v.name}: street "${v.street}" doesn't start with a number`);
    if (!v.city) fail("venues", `${v.name}: no town`);
  }
  const venueNames = new Set<string>();
  for (const L of issues) for (const d of L.divisions) for (const r of [d.thisWeek, d.nextWeek]) for (const m of r?.matches ?? []) if (m.venue) venueNames.add(m.venue);
  for (const n of venueNames) if (!resolveVenue(n, directory)) fail("venues", `"${n}" matches no single bar in the league's directory, so its map link would be a guess`);
}

for (const L of issues) {
  const wk = `${L.season} wk${L.week}`;
  const allTeams = new Set(L.divisions.flatMap((d) => d.standings.map((s) => s.team)));
  const allPlayers = new Set(L.divisions.flatMap((d) => d.teams.flatMap((t) => t.players.map((p) => playerKey(p.name)))));
  if (L.divisions.length !== 8) warn(wk, `${L.divisions.length} divisions`);

  for (const d of L.divisions) {
    const numbers = new Map<number, string>(); // player numbers are unique within a division only
    const at = `${wk} ${d.division}`;
    const names = d.standings.map((s) => s.team);
    const known = new Set(names);
    if (names.length < 6) fail(at, `only ${names.length} teams in the standings`);

    // Page 10 lists the same teams (absent only in the week 1 issue).
    if (L.week > 1) {
      const pg10 = d.teams.map((t) => t.name);
      const missing = names.filter((n) => !pg10.includes(n));
      const extra = pg10.filter((n) => !known.has(n));
      if (missing.length || extra.length) fail(at, `page 10 teams differ: missing ${missing.join(", ")} extra ${extra.join(", ")}`);
      for (const t of d.teams) {
        if (!t.players.length) fail(at, `${t.name} has no players`);
        for (const p of t.players) {
          const prev = numbers.get(p.number);
          if (prev && prev !== p.name) fail(at, `player #${p.number} is both ${prev} and ${p.name}`);
          numbers.set(p.number, p.name);
        }
      }
    }

    // Results: each team once, games add up.
    if (d.results) {
      const seen = [...d.results.matches.flatMap((m) => [m.away.team, m.home.team]), ...d.results.byes];
      for (const t of seen) if (!known.has(t)) fail(at, `results name "${t}" not in standings`);
      for (const n of names) {
        const c = seen.filter((t) => t === n).length;
        if (c !== 1) fail(at, `${n} appears ${c} times in results`);
      }
      for (const m of d.results.matches) {
        if (m.note) warn(at, `${m.away.team} @ ${m.home.team}: ${m.note}`);
        for (const s of [m.away, m.home]) {
          if (!s.gamesWon) continue;
          const g = s.gamesWon.singles301 + s.gamesWon.singlesCricket + s.gamesWon.doublesCricket + s.gamesWon.doubles501;
          if (g !== s.score) warn(at, `${s.team} scored ${s.score} but won ${g} games`);
        }
        // Short-handed teams forfeit games, so under 24 is normal.
        if ((m.away.score ?? 0) + (m.home.score ?? 0) > 24) fail(at, `${m.away.team} @ ${m.home.team} totals over 24`);
      }
    } else if (L.week > 1) fail(at, "no results");

    // Fixtures: each team once per week.
    for (const [label, round] of [["this week", d.thisWeek], ["next week", d.nextWeek]] as const) {
      if (!round) {
        // The week 1 page 5 recaps last season; once the brackets are printed, the regular season's
        // matches run out (week 14 has no next week, the tournament issue has none at all).
        if (L.week > 1 && !d.bracket) warn(at, `no ${label} fixtures`);
        continue;
      }
      const seen = [...round.matches.flatMap((m) => [m.away, m.home]), ...round.byes];
      for (const t of seen) if (!known.has(t)) fail(at, `${label} name "${t}" not in standings`);
      for (const n of names) {
        const c = seen.filter((t) => t === n).length;
        if (c !== 1) fail(at, `${n} appears ${c} times in ${label} (week ${round.week})`);
      }
      for (const m of round.matches) if (!m.venue) fail(at, `${label}: ${m.away} @ ${m.home} has no venue`);
      // The editor picks every one of this week's matches on page 5.
      if (label === "this week" && L.week > 1)
        for (const m of round.matches) if (!d.picks?.some((p) => p.away === m.away && p.home === m.home)) warn(at, `no newsletter pick found for ${m.away} @ ${m.home}`);
    }

    // Records, hot darts.
    for (const r of d.records) {
      if (!r.holders.length) fail(at, `${r.category} has no holders`);
      for (const h of r.holders) {
        if (!allTeams.has(h.team)) fail(at, `${r.category} team "${h.team}" unresolved`);
        if (!h.players.length) fail(at, `${r.category} holder with no players`);
        for (const p of h.players) if (L.week > 1 && !allPlayers.has(playerKey(p))) warn(at, `${r.category} player "${p}" not on any roster`);
        if (!h.date) warn(at, `${r.category} ${h.players.join(" & ")} has no date`);
      }
    }
    for (const h of d.hotDarts) if (!known.has(h.team)) fail(at, `hot dart team "${h.team}" unresolved (${h.players.join(" & ")}, ${h.feat})`);
  }
  for (const p of L.perfectThrows) {
    if (!p.division) fail(wk, `perfect throw team "${p.team}" unresolved (${p.player})`);
    if (!p.kind) fail(wk, `perfect throw ${p.player} has no section`);
    if (!p.dates.length) fail(wk, `perfect throw ${p.player} has no dates`);
  }
}

// ---- Across issues ----
const pairKey = (away: string, home: string) => `${away} @ ${home}`;
const roundKeys = (r: Round | null) => new Set(r ? [...r.matches.map((m) => pairKey(m.away, m.home)), ...r.byes.map((b) => `BYE ${b}`)] : []);

// Teams whose scoresheet missed press time. The newsletter adds those points in a later issue,
// sometimes in pieces, so after a late sheet a team's point mismatches are only warnings.
const late = new Set<string>();
const signed = (n: number) => (n < 0 ? `${n}` : `+${n}`);
const unreported = (div: LeagueWeek["divisions"][number] | undefined) =>
  (div?.results?.matches ?? []).filter((m) => m.away.score === null || m.home.score === null).flatMap((m) => [m.away.team, m.home.team]);
for (const d of issues[0]?.divisions ?? []) for (const t of unreported(d)) late.add(t);

for (let i = 1; i < issues.length; i++) {
  const [prev, cur] = [issues[i - 1], issues[i]];
  const wk = `${cur.season} wk${cur.week}`;
  if (cur.week !== prev.week + 1) warn(wk, `follows wk${prev.week}; cross-week checks may be off`);
  for (const d of cur.divisions) {
    const at = `${wk} ${d.division}`;
    const p = prev.divisions.find((x) => x.division === d.division);
    if (!p || !d.results) continue;

    // Standings move by exactly the result. A 12-12 tie goes to the 1001 tiebreaker.
    const thisLate = new Set(unreported(d));
    const delta = new Map<string, { points: number; w: number; l: number; tied: boolean }>();
    for (const m of d.results.matches) {
      if (m.away.score === null || m.home.score === null) continue;
      for (const [us, them] of [[m.away, m.home], [m.home, m.away]]) {
        const tied = us.score === them.score;
        const won = us.score! > them.score! || (tied && us.tiebreaker1001 === "W");
        const lost = us.score! < them.score! || (tied && us.tiebreaker1001 === "L");
        delta.set(us.team, { points: us.score!, w: won ? 1 : 0, l: lost ? 1 : 0, tied });
      }
    }
    for (const s of d.standings) {
      const before = p.standings.find((x) => x.team === s.team) ?? { points: 0, wins: 0, losses: 0 };
      const dl = delta.get(s.team) ?? { points: 0, w: 0, l: 0, tied: false }; // bye or missing sheet
      const points = s.points - before.points;
      const games = s.wins + s.losses - before.wins - before.losses;
      const record = s.wins - before.wins === dl.w && s.losses - before.losses === dl.l;
      if (late.has(s.team) && (points !== dl.points || !record)) {
        warn(at, `${s.team}: late scoresheet adjustment (${signed(points - dl.points)} points, ${games} games)`);
        continue;
      }
      if (thisLate.has(s.team)) continue;
      if (points !== dl.points) fail(at, `${s.team} points ${before.points} -> ${s.points}, but scored ${dl.points}`);
      if (!record) {
        const msg = `${s.team} record ${before.wins}-${before.losses} -> ${s.wins}-${s.losses}, result ${dl.w ? "W" : dl.l ? "L" : "-"}`;
        // A tied score's winner hinges on page 2's 1001 column, which has disagreed with the standings.
        if (dl.tied) warn(at, `${msg} (tied score: page 2's tiebreaker disagrees with the standings)`);
        else fail(at, msg);
      }
    }
    for (const t of thisLate) late.add(t);

    // Last issue's "this week" is what was played.
    const played = new Set([...d.results.matches.map((m) => pairKey(m.away.team, m.home.team)), ...d.results.byes.map((b) => `BYE ${b}`)]);
    if (p.thisWeek?.week === d.results.week) {
      for (const k of roundKeys(p.thisWeek)) if (!played.has(k)) warn(at, `wk${d.results.week} listed "${k}" but results differ`);
    }
    // Last issue's "next week" is this issue's "this week".
    if (p.nextWeek && d.thisWeek && p.nextWeek.week === d.thisWeek.week) {
      const now = roundKeys(d.thisWeek);
      for (const k of roundKeys(p.nextWeek)) if (!now.has(k)) warn(at, `wk${d.thisWeek.week} fixture "${k}" changed since last issue`);
    }
  }
}

// ---- The banquet issue: agrees with the last weekly issue and the hand-entered bracket ----
for (const wb of all.filter(isBanquetIssue)) {
  const { end, standings, brackets } = parseBanquet(wb);
  const at = `${end.season} banquet`;
  const last = issues.filter((l) => l.season === end.season).at(-1);
  const allTeams = new Set([...standings.values()].flat().map((s) => s.team));
  if (end.divisions.length !== 8) warn(at, `${end.divisions.length} divisions`);
  for (const p of [...end.perfectThrows, ...end.tournamentThrows]) {
    if (!p.division || !p.dates.length || !p.kind) fail(at, `perfect throw ${p.player} (${p.team}) not fully read`);
  }
  const allPeople = new Set(end.divisions.flatMap((d) => d.teams.flatMap((t) => t.players.map((p) => playerKey(p.name)))));
  const bracketPath = `data/${end.season}/bracket.json`;
  const entered: BracketFile | null = existsSync(bracketPath) ? JSON.parse(readFileSync(bracketPath, "utf8")) : null;
  const score = (s: string | null | undefined) => s?.replace(/[()]/g, "") ?? null;
  // Our own figures against the printed league-wide and by-team tables (pages 26 to 31).
  const everyone = new Map(end.divisions.flatMap((d) => d.teams.flatMap((t) => t.players.map((p) => [`${t.code} ${playerKey(p.name)}`, p] as const))));
  const byTeam = new Map(end.divisions.flatMap((d) => d.teams.map((t) => [t.code, teamStats(t.players)] as const)));
  const GAMES = {
    "Singles 301 Win Percentage": "singles301", "Singles Cricket Win Percentage": "singlesCricket",
    "Doubles Cricket Win Percentage": "doublesCricket", "Doubles 501 Win Percentage": "doubles501",
    "Singles Win Percentage": "singles", "Doubles Win Percentage": "doubles", "Singles+Doubles Win Percentage": "total",
  } as const;
  const printed = printedLeaders(wb);
  if (printed.filter((l) => l.player).length < 400 || printed.filter((l) => !l.player).length !== byTeam.size * 4) fail(at, `only ${printed.length} lines read from the printed leaderboards`);
  for (const l of printed) {
    const who = l.player ? `${l.player} (${l.code})` : l.code;
    const from = l.player ? everyone.get(`${l.code} ${playerKey(l.player)}`) : byTeam.get(l.code);
    if (!from) { fail(at, `${l.table}: ${who} not in the statistics`); continue; }
    const game = GAMES[l.table as keyof typeof GAMES];
    if (!game && l.table !== "All-Star Point Average") { fail(at, `unknown table "${l.table}"`); continue; }
    const wl = game && (from as Partial<Record<typeof game, WL>>)[game];
    if (game && !wl) { fail(at, `${l.table}: no figure for ${who}`); continue; }
    const [a, b] = wl ? [wl.w, wl.l] : [from.allStarPoints, from.gamesPlayed];
    if (a !== l.a || b !== l.b) (l.player ? fail : warn)(at, `${l.table}: ${who} printed ${l.a}, ${l.b}, statistics give ${a}, ${b}`);
  }
  for (const d of end.divisions) {
    const here = `${at} ${d.division}`;
    const names = new Set(standings.get(d.division)!.map((s) => s.team));
    for (const t of d.teams) if (!names.has(t.name)) fail(here, `statistics name "${t.name}" not in standings`);
    if (d.teams.length !== names.size) fail(here, `${d.teams.length} teams in the statistics, ${names.size} in the standings`);
    const people = [...d.awards.singles, ...d.awards.allStarPoints, ...d.awards.womenSingles, ...d.awards.womenAllStarPoints, ...(d.awards.mvp ? [d.awards.mvp] : []), ...d.teamOfSeason];
    const roster = new Map(d.teams.flatMap((t) => t.players.map((p) => [playerKey(p.name), t.name] as const)));
    for (const p of people) if (roster.get(playerKey(p.player)) !== p.team) fail(here, `award or pick ${p.player} (${p.team}) not on that roster`);
    if (!d.awards.singles.length || !d.awards.allStarPoints.length || !d.awards.mvp || !d.teamOfSeason.length) fail(here, "an award is missing");
    // The names listed as beating the singles winner account for every game they lost.
    if (!d.beatTheBest.length) fail(here, "nobody listed as beating the singles winner");
    for (const b of d.beatTheBest) {
      const winner = [...d.awards.singles, ...d.awards.womenSingles].find((x) => x.player === b.player && x.team === b.team);
      if (!winner) fail(here, `${b.player} listed as beaten but won no singles award`);
      else if (winner.l !== b.by.length) fail(here, `${b.player} lost ${winner.l} singles, but ${b.by.length} are listed`);
      for (const x of b.by) if (!allPeople.has(playerKey(x.player))) warn(here, `${x.player}, who beat ${b.player}, not on any roster`);
    }
    for (const r of d.records) for (const h of r.holders) if (!allTeams.has(h.team) || !h.players.length || !h.date) fail(here, `${r.category} holder not fully read`);

    const before = last?.divisions.find((x) => x.division === d.division);
    if (before) {
      const line = (s: { team: string; wins: number; losses: number; points: number }) => `${s.team} ${s.wins}-${s.losses} ${s.points}`;
      if (before.standings.map(line).join() !== standings.get(d.division)!.map(line).join()) fail(here, "final standings differ from the last weekly issue's");
      const old = new Map(before.teams.flatMap((t) => t.players.map((p) => [`${t.name} ${p.name}`, JSON.stringify(p)] as const)));
      for (const t of d.teams) for (const p of t.players) if (old.get(`${t.name} ${p.name}`) !== JSON.stringify(p)) warn(here, `${p.name} (${t.name}): stats corrected since the last weekly issue`);
      for (const r of d.records) if (JSON.stringify(before.records.find((x) => x.category === r.category)) !== JSON.stringify(r)) warn(here, `${r.category} corrected since the last weekly issue`);
    }

    const b = brackets.get(d.division);
    if (!b) { fail(here, "no tournament results"); continue; }
    if (b.final.winner !== d.final.champion || score(b.final.venue) !== d.final.score) fail(here, `pages 1 and 3 disagree on the final`);
    const e = entered?.divisions[d.division];
    if (!e) continue;
    const games = [
      ...b.quarterfinals.map((g, i) => ["quarterfinal", g, e.quarterfinals?.[i], e.scores?.quarterfinals?.[i]] as const),
      ...b.semifinals.map((g, i) => ["semifinal", g, e.semifinals?.[i], e.scores?.semifinals?.[i]] as const),
      ["final", b.final, e.final, e.scores?.final] as const,
    ];
    for (const [round, g, winner, given] of games) {
      if (g.winner !== (winner ?? null)) fail(here, `${round}: newsletter says ${g.winner} won, bracket.json says ${winner}`);
      if (score(g.venue) !== (given ?? null)) fail(here, `${round} (${g.winner}): newsletter says ${score(g.venue)}, bracket.json says ${given}`);
    }
  }
}

const summary = (label: string, list: string[]) => {
  if (!list.length) return;
  console.log(`\n${label} (${list.length}):`);
  for (const line of list) console.log(`  ${line}`);
};
console.log(`Checked ${issues.length} issues: ${issues.map((l) => `wk${l.week}`).join(" ")}`);
summary("Warnings", warnings);
summary("Failures", problems);
if (problems.length) process.exit(1);
console.log("\nAll checks passed.");
