/** Pure helpers that turn a season of league issues into what each page shows. */
import { teamWeekOf } from "../parser/league";
import { norm } from "../parser/names";
import { TEAM } from "../parser/team";
import type { Bracket, BracketMatch, DivisionWeek, LeagueDivision, LeagueWeek, Match, Pick, Round, SeasonEnd, Standing, TeamWeek } from "../parser/types";
import { addDays, nextTournament, shortDate, teamSchedule, teamSlug, type SeasonSchedule } from "./model";
import type { SeasonData } from "./store";

const TERM_NAMES: Record<string, string> = { Wi: "Winter", Sp: "Spring", Su: "Summer", Fa: "Fall" };

/** "Fa26" -> "Fall 2026". */
export const seasonLabel = (season: string): string =>
  `${TERM_NAMES[season.slice(0, 2)] ?? season.slice(0, 2)} 20${season.slice(2)}`;

/**
 * "week 13 of 14", or "tournaments" for the issue that comes out after the regular season
 * (the tournament issue is numbered week 15 of a 14-week season).
 */
export const weekLabel = (week: number, seasonWeeks?: number | null): string =>
  seasonWeeks && week > seasonWeeks ? "tournaments" : `week ${week}${seasonWeeks ? ` of ${seasonWeeks}` : ""}`;

/** True once an issue's results cover the regular season's last week. */
export const isFinal = (resultsWeek: number | null | undefined, seasonWeeks?: number | null): boolean =>
  !!resultsWeek && !!seasonWeeks && resultsWeek >= seasonWeeks;

/** Which results a table is from, as a short label: "Through week 12 of 14" (like the Players tab's "Through week 12"). */
export const resultsLabel = (results: { week: number }, seasonWeeks?: number | null): string =>
  `Through week ${results.week}${seasonWeeks ? ` of ${seasonWeeks}` : ""}`;

/**
 * The league's current match night, the same for every division, for the pill under a division's
 * title: the next regular night still to come ("Week 13 of 14"), else the next tournament round from
 * the bracket ("Quarterfinals, Nov 18"), else the next tournament night in `keyDates`; "tonight" on
 * the night itself. Null once the season is over.
 */
export function currentWeek(data: SeasonData, issue: LeagueWeek, today: string): string | null {
  const schedule = data.schedule?.season === issue.season ? data.schedule : undefined;
  const night = schedule?.weeks.find((w) => w.date >= today);
  if (night) return `Week ${night.week} of ${schedule!.weeks.length}${night.date === today ? ", tonight" : ""}`;
  const dates = issue.divisions.find((d) => d.bracket)?.bracket?.dates;
  const rounds: [string, string | null | undefined][] = [["Quarterfinals", dates?.quarterfinals], ["Semifinals", dates?.semifinals], ["Final", dates?.final]];
  const round = rounds.find(([, d]) => d && d >= today);
  const next = round ? { name: round[0], date: round[1]! } : (() => {
    const t = nextTournament(schedule, today);
    return t ? { name: "Tournament", date: t.date } : null;
  })();
  if (!next) return null;
  return next.date === today ? `${next.name} tonight` : `${next.name}, ${shortDate(next.date, false)}`;
}

/**
 * Page 1's RDL Headlines for a division, one story each: the newsletter runs them together with
 * semicolons. Each starts with a capital.
 */
export const headlineStories = (text: string): string[] =>
  text.split(/;\s+/).map((t) => t.trim()).filter(Boolean).map((t) => t[0].toUpperCase() + t.slice(1));

/**
 * Nicknames the editor uses that aren't in a team's name, by the standings name. Kept by hand; a
 * new one shows up as plain text until it's added here.
 */
const NICKNAMES: Record<string, string[]> = {
  "Cheap Shots": ["Cheapies"],
  "Nine Lives": ["Niners"],
  "SofaKings": ["Sofa"],
  "Down to F, Again": ["DTF"],
  "Shark Shooters": ["Sharks"],
  "Banging the Wire": ["Bangin"],
  "Runs with Corks": ["Cork"],
  "Consistently Inconsistent": ["Inconsist"],
};

// Words that join a name together ("for", "the") or are too ordinary to mean a team on their own
// ("Point", "Darts", "Mark", which could be a player's first name). They still count inside a
// longer run of the name: "Two Time", "What's the Point", "Down to F".
const JOINING = new Set(["the", "a", "an", "of", "and", "for", "to", "in", "on", "at", "with", "who", "say", "&"]);
const ORDINARY = new Set([
  "point", "dart", "darts", "throw", "down", "time", "side", "out", "so", "why", "we", "it", "two", "double", "off",
  "under", "little", "said", "she", "what's", "mark", "up", "again", "done", "dirt", "cheap", "eye", "red", "ing", "are", "you", "ni",
]);

export type Mention = string | { text: string; team: string };

/**
 * The editor's prose split into plain text and the teams he names, for linking. He writes teams
 * short ("Menace", "the Kids", "Rippin's"), so any run of words from a team's standings name counts,
 * as long as it starts with a capital, isn't only joining or ordinary words, and fits just one team
 * in the division. Longest runs win ("Death Throw" over "Death"). The words stay his: only the
 * link knows the full name. A leading "the" and a trailing "'s" are left outside the link.
 */
export function teamMentions(text: string, teams: string[]): Mention[] {
  const owners = new Map<string, Set<string>>();
  const add = (phrase: string, team: string) => {
    if (!owners.has(phrase)) owners.set(phrase, new Set());
    owners.get(phrase)!.add(team);
  };
  for (const team of teams) {
    const words = team.match(/[A-Za-z0-9][A-Za-z0-9']*|&/g) ?? [];
    for (let i = 0; i < words.length; i++) {
      for (let j = i + 1; j <= words.length; j++) {
        const run = words.slice(i, j);
        if (!/^[A-Z0-9]/.test(run[0]) || JOINING.has(run[0].toLowerCase()) || JOINING.has(run.at(-1)!.toLowerCase())) continue;
        const plain = run.every((w) => JOINING.has(w.toLowerCase()) || ORDINARY.has(w.toLowerCase()));
        // A number alone is a game ("sweeps 501"), never "Area 501".
        if (run.length === 1 ? plain || run[0].length < 3 || /^\d+$/.test(run[0]) : run.every((w) => JOINING.has(w.toLowerCase()))) continue;
        add(run.join(" ").toLowerCase(), team);
      }
    }
    for (const nick of NICKNAMES[team] ?? []) add(nick.toLowerCase(), team);
  }
  const phrases = [...owners].filter(([, t]) => t.size === 1).map(([p]) => p).sort((a, b) => b.length - a.length);
  if (!phrases.length) return [text];
  // Words in the prose may be joined by spaces, hyphens or a comma ("Off Constantly-Reboot", "Down to F, Again").
  // Case is ignored after the first letter ("Down To F"), but a name has to start with a capital.
  const pattern = phrases.map((p) => p.split(" ").map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("[\\s,\\-/]+")).join("|");
  const re = new RegExp(`(?<![A-Za-z0-9'])(?:${pattern})(?![A-Za-z0-9])`, "gi");
  const out: Mention[] = [];
  let last = 0;
  for (const m of text.matchAll(re)) {
    const key = m[0].split(/[\s,\-/]+/).join(" ").toLowerCase();
    const team = [...owners.get(key) ?? []][0];
    if (!team || !/^[A-Z0-9]/.test(m[0])) continue;
    if (m.index! > last) out.push(text.slice(last, m.index));
    out.push({ text: m[0], team });
    last = m.index! + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** A hot dart with its division, for league-wide lists. */
export type LeagueHotDart = { players: string[]; team: string; feat: string; division: string };

// Fewest darts a fast game could take, so fast games of different kinds compare fairly.
const GAME_BASE: Record<string, number> = { "301": 9, "501": 15, "1001": 25, SCkt: 8, DCkt: 8 };

/**
 * How rare a hot dart is, lower first: 9-marks, Ton-80s, 6-bulls, fast games (fewest darts for
 * the game), big ins and outs, 5-bulls, then all-star points (most first), then anything else.
 */
export function hotDartRank(feat: string): [number, number] {
  let m: RegExpMatchArray | null;
  if ((m = feat.match(/^(\d+)m$/))) return [0, -Number(m[1])];
  if ((m = feat.match(/^T(\d+)$/))) return [1, -Number(m[1])];
  if ((m = feat.match(/^(\d+)-Bulls$/)) && Number(m[1]) >= 6) return [2, -Number(m[1])];
  if ((m = feat.match(/^(\d+)-dart (\w+)/))) return [3, Number(m[1]) / (GAME_BASE[m[2]] ?? 20)];
  if ((m = feat.match(/^(\d+)-(In|Out)$/))) return [4, -Number(m[1])];
  if ((m = feat.match(/^(\d+)-Bulls$/))) return [5, -Number(m[1])];
  if ((m = feat.match(/^([\d.]+) ASPs$/))) return [6, -Number(m[1])];
  return [7, 0];
}

/** Hot darts, rarest first; ties keep the newsletter's order. */
export const rankHotDarts = <T extends { feat: string }>(list: T[]): T[] =>
  list.map((h, i) => ({ h, i, r: hotDartRank(h.feat) }))
    .sort((a, b) => a.r[0] - b.r[0] || a.r[1] - b.r[1] || a.i - b.i)
    .map((x) => x.h);

/** The newsletter's shorthand for a feat, written out: "9m" is "9-marks", "T80" is "Ton-80". */
export const featLabel = (feat: string): string =>
  feat.replace(/^(\d+)m$/, "$1-marks").replace(/^T(\d+)$/, "Ton-$1")
    .replace(/ SCkt\b/, " singles cricket").replace(/ DCkt\b/, " doubles cricket");

/** Who won a page 2 match: the higher score, or the 1001 at 12-12. Null when it isn't known. */
export function matchWinner(m: Match): "away" | "home" | null {
  const a = m.away.score, h = m.home.score;
  if (a == null || h == null) return null;
  if (a !== h) return a > h ? "away" : "home";
  return m.away.tiebreaker1001 === "W" ? "away" : m.home.tiebreaker1001 === "W" ? "home" : null;
}

export const divisionIn = (issue: LeagueWeek | undefined, division: string): LeagueDivision | undefined =>
  issue?.divisions.find((d) => d.division === division.toUpperCase());

/** A team's standings name from its URL slug, in the newest issue. */
export function teamBySlug(issue: LeagueWeek | undefined, division: string, slug: string): string | undefined {
  return divisionIn(issue, division)?.standings.find((s) => teamSlug(s.team) === slug)?.team;
}

/** One team's view of every issue this season, oldest first. */
export const teamHistory = (data: SeasonData, team: string): TeamWeek[] =>
  data.issues.map((l) => teamWeekOf(l, team)).filter((w): w is TeamWeek => w !== null);

/** Every team's view of every issue in a division (for working out other teams' schedules). */
export function divisionHistory(data: SeasonData, division: string): TeamWeek[] {
  return data.issues.flatMap((l) =>
    (divisionIn(l, division)?.standings ?? []).map((s) => teamWeekOf(l, s.team)).filter((w): w is TeamWeek => w !== null));
}

/** Page 10 for one division, one entry per issue (for scouting and the leaderboard). */
export function divisionWeeks(data: SeasonData, division: string): DivisionWeek[] {
  return data.issues.flatMap((l) => {
    const d = divisionIn(l, division);
    return d ? [{ season: l.season, week: l.week, division: d.division, teams: d.teams }] : [];
  });
}

/** Ours is hand-entered; every other team's is worked out from the newsletters. */
export function scheduleFor(data: SeasonData, team: string, division: string): SeasonSchedule | undefined {
  if (!data.schedule) return undefined;
  if (norm(team) === norm(TEAM.name)) return data.schedule;
  return teamSchedule(team, divisionHistory(data, division), data.schedule);
}

/** One week of a division's season: final scores once played, otherwise the matchups. */
export type DivisionRound = (
  | { week: number; date: string; played: true; matches: Match[]; byes: string[] }
  | { week: number; date: string; played: false; matches: Round["matches"]; byes: string[] }
) & {
  /** The newsletter editor's picks for the week, from the issue dated that night. */
  picks: Pick[];
};

/**
 * Every week of a division's season that any issue covers, in order. A played week comes from
 * page 2 of the issue after it; a week still to come from page 5 of the newest issue that lists
 * it (so a reschedule wins). Dates come from the hand-entered schedule when it has the week.
 */
export function divisionRounds(data: SeasonData, division: string): DivisionRound[] {
  const rounds = new Map<number, DivisionRound>();
  // Issue N's page 5 picks week N's matches.
  const picksFor = new Map<number, Pick[]>();
  for (const issue of data.issues) {
    const d = divisionIn(issue, division);
    if (d?.thisWeek && d.picks?.length) picksFor.set(d.thisWeek.week, d.picks);
  }
  const scheduled = (week: number) =>
    data.schedule?.season === data.season ? data.schedule.weeks.find((w) => w.week === week)?.date : undefined;
  for (const issue of data.issues) {
    const d = divisionIn(issue, division);
    if (!d) continue;
    for (const [round, date] of [[d.thisWeek, issue.issueDate], [d.nextWeek, addDays(issue.issueDate, 7)]] as const) {
      if (round && !rounds.get(round.week)?.played)
        rounds.set(round.week, { week: round.week, date: scheduled(round.week) ?? date, played: false, matches: round.matches, byes: round.byes, picks: picksFor.get(round.week) ?? [] });
    }
    if (d.results)
      rounds.set(d.results.week, { week: d.results.week, date: d.results.date, played: true, matches: d.results.matches, byes: d.results.byes, picks: picksFor.get(d.results.week) ?? [] });
  }
  return [...rounds.values()].sort((a, b) => a.week - b.week);
}

/**
 * Hand-entered tournament facts (data/{season}/bracket.json), for when the league sends a bracket
 * outside the newsletter: final seeds (index 0 = seed 1, null for the bye) and, as rounds are
 * played, the winners in bracket order. They win over what the newsletter printed.
 */
export interface BracketFile {
  season: string;
  divisions: Record<string, {
    seeds?: (string | null)[];
    quarterfinals?: (string | null)[];
    semifinals?: (string | null)[];
    final?: string | null;
    /** As the league's bracket sheet prints them, winner first: "13-3", "12+-12" (won the 1001), "forfeit"; null for a bye. */
    scores?: { quarterfinals?: (string | null)[]; semifinals?: (string | null)[]; final?: string | null };
    /** Bars changed after the newsletter printed them (B's semifinal and final swapped, 2026-11-19). */
    venues?: { semifinals?: (string | null)[]; final?: string | null };
  }>;
}

export function withBracketFile(b: Bracket, file: BracketFile | undefined, division: string): Bracket {
  const o = file?.divisions[division];
  if (!o) return b;
  const pick = (given: string | null | undefined, parsed: string | null) => given ?? parsed;
  return {
    ...b,
    slots: b.slots.map((s) => ({ seed: s.seed, team: s.seed !== null && o.seeds ? o.seeds[s.seed - 1] ?? null : s.team })),
    quarterfinals: b.quarterfinals.map((m, i) => ({ ...m, winner: pick(o.quarterfinals?.[i], m.winner), score: o.scores?.quarterfinals?.[i] ?? m.score })),
    semifinals: b.semifinals.map((m, i) => ({
      ...m, venue: pick(o.venues?.semifinals?.[i], m.venue), winner: pick(o.semifinals?.[i], m.winner), score: o.scores?.semifinals?.[i] ?? m.score,
    })),
    final: { ...b.final, venue: pick(o.venues?.final, b.final.venue), winner: pick(o.final, b.final.winner), score: o.scores?.final ?? b.final.score },
  };
}

/** One team line in a bracket match: who, their seed, and whether the newsletter has placed them yet. */
export interface BracketEntry {
  seed: number | null;
  /** Placed by the newsletter, or (with `projected`) where the latest standings put that seed. */
  team: string | null;
  projected: boolean;
  /** "Winner of 1 v 8" for a later round's line not decided yet; "Bye" for the bye. */
  placeholder: string | null;
}
export interface BracketGame { entries: [BracketEntry, BracketEntry]; venue: string | null; winner: string | null; date: string | null; score: BracketScore | null }

/** A played bracket game's score: games won by each side, or a forfeit. */
export type BracketScore = { winner: number; loser: number; tiebreak: boolean } | { forfeit: true };

/** Reads a score as the bracket sheet prints it, winner first: "13-3", "12+-12" (won on the 1001), "forfeit". */
export function parseBracketScore(text: string | null | undefined): BracketScore | null {
  if (!text) return null;
  if (/^forfeit$/i.test(text.trim())) return { forfeit: true };
  const m = text.trim().match(/^(\d+)(\+?)\s*[-–]\s*(\d+)$/);
  return m ? { winner: Number(m[1]), loser: Number(m[3]), tiebreak: m[2] === "+" } : null;
}
export interface BracketView { rounds: { name: string; date: string | null; games: BracketGame[] }[]; champion: string | null }

/**
 * A division's bracket laid out round by round. First-round lines the newsletter hasn't filled yet
 * take the team in that place in the standings, marked projected, unless that team is already
 * placed somewhere else in the bracket. Later rounds carry the winners written in so far.
 */
export function bracketView(b: Bracket, standings: Standing[]): BracketView {
  // A bye's partner goes straight through, whether the newsletter has written it in or not.
  b = { ...b, quarterfinals: b.quarterfinals.map((m, i) => {
    const [x, y] = [b.slots[2 * i], b.slots[2 * i + 1]];
    const through = x.seed === null ? y.team : y.seed === null ? x.team : null;
    return m.winner || !through ? m : { ...m, winner: through };
  }) };
  const placed = new Set(b.slots.map((s) => s.team).filter(Boolean));
  const first: BracketEntry[] = b.slots.map((s) => {
    if (s.seed === null) return { seed: null, team: null, projected: false, placeholder: "Bye" };
    if (s.team) return { seed: s.seed, team: s.team, projected: false, placeholder: null };
    const guess = standings.find((x) => x.rank === s.seed && !placed.has(x.team))?.team ?? null;
    return { seed: s.seed, team: guess, projected: guess !== null, placeholder: guess ? null : `Seed ${s.seed}` };
  });
  const seedOf = (team: string) => first.find((e) => e.team === team)?.seed ?? null;
  // The seeds that could still turn up on a line: the line's own seed once known, else everyone in the half below it.
  const could = (e: BracketEntry, from: number[]): number[] => (e.team && !e.projected ? [e.seed!].filter((x) => x !== null) : from);
  const orList = (seeds: number[]) => seeds.length > 1 ? `${seeds.slice(0, -1).join(", ")} or ${seeds.at(-1)}` : String(seeds[0] ?? "");
  const next = (games: BracketGame[], pools: number[][]): { entries: BracketEntry[]; pools: number[][] } => {
    const entries: BracketEntry[] = [];
    const out: number[][] = [];
    games.forEach((g, i) => {
      const pool = [...could(g.entries[0], pools[2 * i]), ...could(g.entries[1], pools[2 * i + 1])];
      out.push(g.winner ? [seedOf(g.winner)].filter((x): x is number => x !== null) : pool);
      entries.push(g.winner
        ? { seed: seedOf(g.winner), team: g.winner, projected: false, placeholder: null }
        : { seed: null, team: null, projected: false, placeholder: `Seed ${orList(pool)}` });
    });
    return { entries, pools: out };
  };
  const pairUp = (entries: BracketEntry[], matches: BracketMatch[], date: string | null): BracketGame[] =>
    matches.map((m, i) => ({ entries: [entries[2 * i], entries[2 * i + 1]], venue: m.venue, winner: m.winner, date, score: m.winner ? parseBracketScore(m.score) : null }));
  const qf = pairUp(first, b.quarterfinals, b.dates.quarterfinals);
  const r2 = next(qf, first.map((e) => (e.seed === null ? [] : [e.seed])));
  const sf = pairUp(r2.entries, b.semifinals, b.dates.semifinals);
  const fin = pairUp(next(sf, r2.pools).entries, [b.final], b.dates.final);
  return {
    rounds: [
      { name: "Quarterfinals", date: b.dates.quarterfinals, games: qf },
      { name: "Semifinals", date: b.dates.semifinals, games: sf },
      { name: "Final", date: b.dates.final, games: fin },
    ],
    champion: b.final.winner,
  };
}

/** A division's final, once it's been won: who beat whom, the score, and the editor's write-up of the tournament. */
export interface FinalResult { division: string; date: string | null; winner: string; loser: string | null; score: BracketScore | null; text: string | null }

/** The division's final, or null until its winner is entered in bracket.json. */
export function finalResult(data: SeasonData | undefined, division: LeagueDivision): FinalResult | null {
  if (!data || !division.bracket) return null;
  const final = bracketView(withBracketFile(division.bracket, data.bracket, division.division), division.standings).rounds.at(-1)!.games[0];
  if (!final.winner) return null;
  const write = data.end?.divisions.find((d) => d.division === division.division)?.final;
  return {
    division: division.division, date: final.date, winner: final.winner, score: final.score,
    loser: final.entries.find((e) => e.team && e.team !== final.winner)?.team ?? null,
    text: write && write.champion === final.winner ? write.text : null,
  };
}

/** Every division's final, in order, once all of them are in; else empty. */
export function allFinals(data: SeasonData | undefined, issue: LeagueWeek): FinalResult[] {
  const finals = issue.divisions.map((d) => finalResult(data, d));
  return finals.every((f) => f !== null) ? finals : [];
}

/** "13–7", "12–12, won on the 1001" or "forfeit". */
export const scoreText = (s: BracketScore): string =>
  "forfeit" in s ? "forfeit" : `${s.winner}–${s.loser}${s.tiebreak ? ", won on the 1001" : ""}`;

/**
 * The banquet issue's final player stats, trophy darts and perfect throws, laid over the newest
 * issue (they carry corrections: G's Ton-51 out went from Parker Stark to Chris Mincey in Fa26).
 */
export function withSeasonEnd(issues: LeagueWeek[], end: SeasonEnd | undefined): LeagueWeek[] {
  const last = issues.at(-1);
  if (!end || !last || last.season !== end.season) return issues;
  const divisions = last.divisions.map((d) => {
    const f = end.divisions.find((x) => x.division === d.division);
    return f ? { ...d, teams: f.teams, records: f.records } : d;
  });
  return [...issues.slice(0, -1), { ...last, divisions, perfectThrows: end.perfectThrows }];
}

/** A team's next bracket game, still to be played. */
export interface TournamentMatch {
  kind: "next";
  /** "Quarterfinal", "Semifinal" or "Final". */
  round: string;
  date: string;
  seed: number | null;
  /** The other team once it's known, else null and `opponents` lists who it could still be. */
  opponent: string | null;
  opponentSeed: number | null;
  opponentText: string | null;
  /** Everyone who could still be the opponent, by name ("Brutha Ducks", "Menace 2 Sobriety"). */
  opponents: string[];
  /** The bar, without the newsletter's "*" (a third board may be free). */
  venue: string | null;
}
/** A game already played whose result isn't entered yet, and when the next round is. */
export interface TournamentPending { kind: "pending"; round: string; date: string; opponent: string | null; next: { round: string; date: string } | null }
/** Knocked out, and by whom. */
export interface TournamentOut { kind: "out"; round: string; beatenBy: string }
/** Won the final, over whom and by how much. */
export interface TournamentChampion { kind: "champion"; beat: string | null; score: BracketScore | null }
export type TournamentState = TournamentMatch | TournamentPending | TournamentOut | TournamentChampion;

/**
 * Where a team stands in its division's bracket, from the newest issue and the hand-entered winners,
 * saying only what's certain (owner, 2026-11-19): its next game (on or after today); or, once a
 * game's night has passed and its result isn't entered yet, that game with the result to come and
 * the next round's date; or knocked out; or champions. A bye carries straight on. Null when there's
 * no bracket or the team isn't in it.
 */
export function tournamentMatch(data: SeasonData, division: string, team: string, today: string): TournamentState | null {
  const issue = data.issues.at(-1);
  const d = issue?.divisions.find((x) => x.division === division);
  if (!d?.bracket) return null;
  const view = bracketView(withBracketFile(d.bracket, data.bracket, division), d.standings);
  const placed = (e: BracketEntry) => !e.projected && e.team !== null;
  const mine = (e: BracketEntry) => placed(e) && sameName(e.team!, team);
  // Everyone who could still come out of a game: its winner, else whoever could come out of the games feeding it.
  const alive = (r: number, idx: number): string[] => {
    const g = view.rounds[r].games[idx];
    if (g.winner) return [g.winner];
    if (r === 0) return g.entries.filter(placed).map((e) => e.team!);
    return [...alive(r - 1, 2 * idx), ...alive(r - 1, 2 * idx + 1)];
  };
  const name = (r: number) => view.rounds[r].name.replace(/s$/, "");
  let idx = view.rounds[0].games.findIndex((g) => g.entries.some(mine));
  if (idx < 0) return null;
  for (let r = 0; r < view.rounds.length; r++, idx = Math.floor(idx / 2)) {
    const round = view.rounds[r];
    const g = round.games[idx];
    // Which line of this game is ours: in later rounds, the one fed by the game we came out of.
    const meFirst = r === 0 ? mine(g.entries[0]) : alive(r - 1, 2 * idx).some((t) => sameName(t, team));
    const [me, them] = meFirst ? g.entries : [g.entries[1], g.entries[0]];
    const opponents = r === 0 ? (placed(them) ? [them.team!] : []) : alive(r - 1, meFirst ? 2 * idx + 1 : 2 * idx);
    if (g.winner) {
      if (!sameName(g.winner, team)) return { kind: "out", round: name(r), beatenBy: g.winner };
      if (r === view.rounds.length - 1) return { kind: "champion", beat: placed(them) ? them.team : null, score: g.score };
      continue; // won it, or a bye
    }
    if (!round.date || round.date < today) {
      // Played, result not entered yet: say so, with the next round's date (a fact either way).
      const after = view.rounds[r + 1];
      return {
        kind: "pending", round: name(r), date: round.date ?? today, opponent: opponents.length === 1 ? opponents[0] : null,
        next: after?.date ? { round: after.name, date: after.date } : null,
      };
    }
    const known = opponents.length === 1;
    return {
      kind: "next",
      round: name(r),
      date: round.date,
      seed: me.seed ?? first(view, team),
      opponent: known ? opponents[0] : null,
      opponentSeed: known ? (them.seed ?? first(view, opponents[0])) : null,
      opponentText: known ? null : them.placeholder,
      opponents,
      venue: g.venue?.replace(/\*$/, "").trim() || null,
    };
  }
  return null;
}

/** A team's seed, from the first round. */
const first = (view: BracketView, team: string): number | null =>
  view.rounds[0].games.flatMap((g) => g.entries).find((e) => e.team && sameName(e.team, team))?.seed ?? null;

const sameName = (a: string, b: string) => norm(a) === norm(b);

/**
 * Hot dart feats in title case: "15-dart 301" reads "15-Dart 301" ("8m" and "ASPs" stay as printed).
 * Notes in brackets are dropped, like which darts made the 8 marks: "8m (trip,trip,Dbull)" reads "8m" (owner, 2026-12-22).
 */
export const titleFeat = (feat: string) => feat.replace(/\s*\([^)]*\)/g, "").replace(/(^|[\s\-(,])([a-z])/g, (_, before: string, c: string) => before + c.toUpperCase());

/** One played week of a team's season, as the standings' form strip shows it. */
export type FormNight =
  | { week: number; date: string; bye: true }
  | { week: number; date: string; bye?: false; opponent: string; opponentShort: string; home: boolean;
      us: number | null; them: number | null; result: "W" | "L" | null; tiebreak: boolean; note?: string };

/**
 * A team's season so far, oldest first: every played week from `divisionRounds`, its opponent,
 * home or away, the score and the result (a 12–12 goes to whoever won the 1001; a missing
 * scoresheet has no result). Weeks it had a bye show as byes; weeks with no data are left out.
 */
export function teamForm(rounds: DivisionRound[], team: string): FormNight[] {
  const out: FormNight[] = [];
  for (const r of rounds) {
    if (!r.played) continue;
    const m = r.matches.find((x) => x.home.team === team || x.away.team === team);
    if (!m) {
      if (r.byes.includes(team)) out.push({ week: r.week, date: r.date, bye: true });
      continue;
    }
    const home = m.home.team === team;
    const [us, them] = home ? [m.home, m.away] : [m.away, m.home];
    const scored = us.score != null && them.score != null;
    const tiebreak = scored && us.score === them.score;
    const won = !scored ? null
      : us.score! > them.score! || (tiebreak && us.tiebreaker1001 === "W") ? true
      : them.score! > us.score! || (tiebreak && them.tiebreaker1001 === "W") ? false : null;
    out.push({
      week: r.week, date: r.date, opponent: them.team, opponentShort: them.short, home,
      us: us.score, them: them.score, result: won == null ? null : won ? "W" : "L", tiebreak,
      ...(m.note ? { note: m.note } : {}),
    });
  }
  return out;
}
