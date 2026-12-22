import { fullTeamName, norm } from "../parser/names";
import type { DivisionWeek, MatchResult, Player, Standing, TeamWeek, WL } from "../parser/types";
import { resolveVenue, venueBar, type Venue } from "../parser/venueMatch";

export interface SeasonSchedule {
  season: string;
  division: string;
  weeks: ({ week: number; date: string; bye: true }
    | { week: number; date: string; home: boolean; opponent: string; venue: string; score?: Score })[];
  /** No longer used: map links come from the league's own venue directory (data/{season}/venues.json). */
  venues?: Record<string, { maps: string }>;
  keyDates: { date: string; label: string }[];
}

export type Score = { us: number; them: number };

export interface FixtureRow {
  week: number;
  date: string;
  bye: boolean;
  home: boolean;
  opponent: string;
  venue: string;
  /** Final score: from a parsed newsletter, or entered by hand in schedule.json for weeks we have no issue for. */
  score: Score | null;
  /** Full result detail, only when parsed from a newsletter. */
  result: MatchResult | null;
  status: "past" | "current" | "future";
}

/** "2026-09-23" -> "Wed Sep 23". Parsed at noon so no timezone shifts the day. */
export function shortDate(iso: string, weekday = true): string {
  const d = new Date(`${iso}T12:00:00`);
  return d.toLocaleDateString("en-US", { weekday: weekday ? "short" : undefined, month: "short", day: "numeric" });
}

/** Today's date in the viewer's timezone as "YYYY-MM-DD". */
export function todayIso(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

export const pct = ({ w, l }: WL): number | null => (w + l ? w / (w + l) : null);

export const fmtPct = (x: number | null, digits = 0): string => (x === null ? "–" : `${(x * 100).toFixed(digits)}%`);

export const fmtWL = ({ w, l }: WL): string => `${w}–${l}`;

export const sortWeeks = (weeks: TeamWeek[]): TeamWeek[] =>
  [...weeks].sort((a, b) => a.issueDate.localeCompare(b.issueDate));

/** The standings row for a team name, allowing short or abbreviated names. */
export function findStanding(name: string, standings: Standing[]): Standing | undefined {
  const full = fullTeamName(name, standings.map((s) => s.team));
  return standings.find((s) => norm(s.team) === norm(full));
}

/** A hand-entered news item from data/news.json, tied to one team and one issue week. */
export interface NewsItem { season: string; week: number; team: string; headline: string; detail?: string }

/** The banner for this issue: a hand-entered item for the shown team wins over clinch news. */
export function breakingNews(current: TeamWeek, seasonWeeks: number, items: NewsItem[]): { headline: string; detail: string } | null {
  const item = items.find((n) => n.season === current.season && n.week === current.week && norm(n.team) === norm(current.team.name));
  if (item) return { headline: item.headline, detail: item.detail ?? "" };
  return clinchNews(current, seasonWeeks);
}

/**
 * Marks the leader `G` (sure to finish first) once no one can catch it on wins: every other team's
 * wins plus every match it could still play (season length less its games so far, so byes and
 * unreported matches only make this cautious) stays below the leader's. A tie isn't enough, since
 * points would then decide. The newsletter's own `G` is kept; without a season length nothing changes.
 */
export function withClinchedFirst(standings: Standing[], seasonWeeks: number | null | undefined): Standing[] {
  if (!seasonWeeks || standings.length < 2 || standings.some((s) => s.clinched === "G")) return standings;
  const leader = standings.reduce((a, b) => (b.wins > a.wins ? b : a));
  const best = Math.max(...standings.filter((s) => s !== leader).map((s) => s.wins + Math.max(0, seasonWeeks - s.wins - s.losses)));
  if (leader.wins <= best) return standings;
  return standings.map((s) => (s === leader ? { ...s, clinched: "G" as const } : s));
}

/** Breaking news for a team that is sure to finish first; null otherwise. */
export function clinchNews(current: TeamWeek, seasonWeeks: number): { headline: string; detail: string } | null {
  const standings = withClinchedFirst(current.standings, seasonWeeks);
  const me = findStanding(current.team.name, standings);
  if (me?.clinched !== "G") return null;
  const headline = `${me.team} clinches the ${current.team.division} Division title`;
  const left = seasonWeeks - (current.week - 1);
  // Old news once the season is over: no "Breaking" strip on the final standings.
  if (left <= 0) return null;
  const next = standings.find((s) => s !== me && s.rank > me.rank) ?? standings.find((s) => s !== me);
  const parts = [`${me.wins}–${me.losses} record`];
  if (next && me.rank === 1) parts.push(`${me.points - next.points} pts clear`);
  if (left > 0) parts.push(`${left} ${left === 1 ? "week" : "weeks"} still to play`);
  return { headline, detail: parts.join(" · ") };
}

/**
 * Every week of the season: schedule, overridden by the newsletter's own fixtures, plus any results we have.
 * With `today`, the current week is the first match night still to come (never before the issue's
 * own week), so the page moves on to next week's match the morning after match night instead of
 * waiting for the next newsletter; once the season's last night has passed, no week is current.
 */
export function buildFixtures(current: TeamWeek, history: TeamWeek[], schedule: SeasonSchedule | undefined, today?: string): FixtureRow[] {
  const results = new Map<number, MatchResult>();
  for (const w of history) {
    if (w.season === current.season && w.lastResult && !("bye" in w.lastResult)) results.set(w.lastResult.week, w.lastResult);
  }
  const names = current.standings.map((s) => s.team);
  const rows = new Map<number, FixtureRow>();
  const status = (week: number): FixtureRow["status"] =>
    week < current.week ? "past" : week === current.week ? "current" : "future";

  for (const s of schedule?.season === current.season ? schedule.weeks : []) {
    rows.set(s.week, {
      week: s.week,
      date: s.date,
      bye: "bye" in s,
      home: "bye" in s ? false : s.home,
      opponent: "bye" in s ? "" : s.opponent,
      venue: "bye" in s ? "" : s.venue,
      score: "bye" in s ? null : s.score ?? null,
      result: null,
      status: status(s.week),
    });
  }
  // Page 5 wins for this week and next week (reschedules, venue changes).
  current.thisWeek && applyNewsletter(current.thisWeek, current.issueDate, 0);
  current.nextWeek && applyNewsletter(current.nextWeek, current.issueDate, 7);
  function applyNewsletter(f: NonNullable<TeamWeek["thisWeek"]>, issueDate: string, offsetDays: number) {
    const prev = rows.get(f.week);
    const date = prev?.date ?? addDays(issueDate, offsetDays);
    rows.set(f.week, "bye" in f
      ? { week: f.week, date, bye: true, home: false, opponent: "", venue: "", score: null, result: null, status: status(f.week) }
      : { week: f.week, date, bye: false, home: f.home, opponent: fullTeamName(f.opponent, names), venue: f.venue, score: prev?.score ?? null, result: null, status: status(f.week) });
  }
  for (const [week, r] of results) {
    const row = rows.get(week);
    if (row) {
      row.result = r;
      row.score = r.score;
    }
  }
  const sorted = [...rows.values()].sort((a, b) => a.week - b.week);
  if (today) {
    const now = sorted.find((r) => r.week >= current.week && r.date >= today)?.week ?? Infinity;
    for (const r of sorted) r.status = r.week < now ? "past" : r.week === now ? "current" : "future";
  }
  return sorted;
}

/**
 * The next division tournament night from the schedule's key dates, for after the regular season.
 * Next season's dates are listed there too, labelled with their season ("Spring 2027 …"), and don't count.
 */
export function nextTournament(schedule: SeasonSchedule | undefined, today: string): { date: string; label: string } | null {
  return schedule?.keyDates.find((k) => k.date >= today && /tournament/i.test(k.label) && !/^(Spring|Fall) \d{4}/.test(k.label)) ?? null;
}

export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function isIOS(nav?: { userAgent: string; platform?: string; maxTouchPoints?: number }): boolean {
  nav ??= typeof navigator === "undefined" ? { userAgent: "" } : navigator;
  return /iPad|iPhone|iPod/.test(nav.userAgent) || (nav.platform === "MacIntel" && (nav.maxTouchPoints ?? 0) > 1);
}

/**
 * Map links for a venue as page 5 prints it ("Brass Tap 1&2"). They search for the street address
 * from the league's directory, never the bar's name, so a business with a similar name elsewhere
 * can't catch the search. A venue missing from the directory falls back to its name (the
 * validator reports any such venue).
 */
export function mapsUrls(venue: string, directory: Venue[] | undefined): { apple: string; google: string } {
  const q = encodeURIComponent(resolveVenue(venue, directory ?? [])?.maps ?? `${venueBar(venue)}, Raleigh, NC`);
  return { apple: `https://maps.apple.com/?q=${q}`, google: `https://www.google.com/maps/search/?api=1&query=${q}` };
}

/**
 * Map links to paste into a chat, written to be read: spaces as + and commas left alone
 * ("https://maps.apple.com/?q=932+NE+Maynard+Road,+Cary,+NC"), since a chat shows a link as typed
 * (owner, 2026-11-20: the encoded ones were unreadable).
 */
export function readableMapsUrls(venue: string, directory: Venue[] | undefined): { apple: string; google: string } {
  const q = resolveVenue(venue, directory ?? [])?.maps ?? `${venueBar(venue)}, Raleigh, NC`;
  const plain = encodeURIComponent(q).replace(/%20/g, "+").replace(/%2C/gi, ",");
  return { apple: `https://maps.apple.com/?q=${plain}`, google: `https://maps.google.com/?q=${plain}` };
}

/** One link per platform, for compact places like the fixtures list. */
export function mapsUrl(venue: string, directory: Venue[] | undefined, ios: boolean): string {
  const urls = mapsUrls(venue, directory);
  return ios ? urls.apple : urls.google;
}

export interface EditorPick {
  /** Full team name of the predicted winner, or null when the prose doesn't say clearly. */
  winner: string | null;
  /** Winner's score first, e.g. "14–10". */
  score: string;
  /** The write-up without its "Match #N: (C Div.)" lead, for featured picks. */
  detail: string | null;
}

/**
 * Boils the editor's prediction down to "who wins, by what". Featured write-ups end with the
 * call ("Area it is, 14-10."); the winner is whichever team the closing clause names.
 */
export function editorPick(
  p: { featured: boolean; text: string },
  us: { name: string; aliases: string[] },
  opponent: string,
): EditorPick | null {
  if (!p.featured) {
    const m = p.text.match(/^(.+?)\s+(\d+),\s*(.+?)\s+(\d+)$/);
    if (!m) return null;
    const [a, b] = [{ team: m[1], n: +m[2] }, { team: m[3], n: +m[4] }].sort((x, y) => y.n - x.n);
    return { winner: a.n === b.n ? null : a.team, score: `${a.n}–${b.n}`, detail: null };
  }
  const detail = p.text.replace(/^Match(?:es)? #[^:]+:\s*\([A-H] Div\.\)\s*/, "");
  const m = detail.match(/(\d+)\s*-\s*(\d+)\.?\s*$/);
  if (!m) return null;
  const last = detail.split(/(?<=[.!?])\s+/).at(-1) ?? "";
  const clause = norm(last.split(/,?\s+but\s+/i).at(-1) ?? "");
  const word = (s: string) => new RegExp(`(^|\\W)${norm(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\W|$)`).test(clause);
  const ours = us.aliases.some(word);
  const theirs = opponent.split(/\s+/).filter((w) => w.length > 3).some(word);
  const winner = ours === theirs ? null : ours ? us.name : opponent;
  return { winner, score: `${m[1]}–${m[2]}`, detail };
}

/** Sum of every player's stats, for the "Whole team" option. */
export function teamTotals(players: Player[]): Player {
  const sum = (k: keyof Player) => players.reduce((a, p) => a + ((p[k] as number) ?? 0), 0);
  const sumWL = (k: keyof Player): WL => ({
    w: players.reduce((a, p) => a + (p[k] as WL).w, 0),
    l: players.reduce((a, p) => a + (p[k] as WL).l, 0),
  });
  const asp = sum("allStarPoints");
  const games = sum("gamesPlayed");
  return {
    number: 0,
    name: "Whole team",
    singles: sumWL("singles"),
    doubles: sumWL("doubles"),
    total: sumWL("total"),
    singles301: sumWL("singles301"),
    singlesCricket: sumWL("singlesCricket"),
    doublesCricket: sumWL("doublesCricket"),
    doubles501: sumWL("doubles501"),
    tiebreaker: sumWL("tiebreaker"),
    allStarPoints: asp,
    gamesPlayed: games,
    aspAverage: games ? Number((asp / games).toFixed(4)) : null,
    matchesPlayed: Math.max(0, ...players.map((p) => p.matchesPlayed)),
  };
}

export const WHOLE_TEAM = "Whole team";

export function playerIn(week: TeamWeek, name: string): Player | undefined {
  return name === WHOLE_TEAM ? teamTotals(week.players) : week.players.find((p) => p.name === name);
}

export interface WeekGames {
  week: number;
  /** Games won and lost that week; both null when no newsletter isolates the week (a gap, not zero). */
  won: number | null;
  lost: number | null;
  /** Whole-team view: who we played. */
  opponent?: string;
}

/**
 * Games won and lost in each week played so far. The whole team comes from match scores (every
 * week with a result). A player's week is the difference between consecutive issues' season
 * totals, so it only exists when issues for that week and the one before are both in data/.
 */
export function weeklyGames(current: TeamWeek, history: TeamWeek[], fixtures: FixtureRow[], name: string): WeekGames[] {
  const weeks = Array.from({ length: Math.max(0, current.week - 1) }, (_, i) => i + 1);
  if (name === WHOLE_TEAM) {
    const byWeek = new Map(fixtures.map((f) => [f.week, f]));
    return weeks.map((week) => {
      const f = byWeek.get(week);
      return f?.score
        ? { week, won: f.score.us, lost: f.score.them, opponent: f.opponent }
        : { week, won: null, lost: null, opponent: f?.opponent };
    });
  }
  // Season totals keyed by the week they run through. Before week 1, everyone is 0–0.
  const totals = new Map<number, WL>([[0, { w: 0, l: 0 }]]);
  for (const issue of history) {
    const p = issue.season === current.season ? playerIn(issue, name) : undefined;
    if (p) totals.set(issue.week - 1, p.total);
  }
  return weeks.map((week) => {
    const [a, b] = [totals.get(week - 1), totals.get(week)];
    return a && b ? { week, won: b.w - a.w, lost: b.l - a.l } : { week, won: null, lost: null };
  });
}

export interface FormPoint extends WeekGames {
  /** Win % that night. */
  night: number | null;
  /** Win % for the season so far. */
  season: number | null;
}

/** Each week's own win %, and the season's so far. */
export function form(weeks: WeekGames[]): FormPoint[] {
  const sum = (ws: WeekGames[]): WL => ws.reduce((a, w) => ({ w: a.w + (w.won ?? 0), l: a.l + (w.lost ?? 0) }), { w: 0, l: 0 });
  return weeks.map((w, i) => {
    if (w.won === null) return { ...w, night: null, season: null };
    return { ...w, night: pct({ w: w.won, l: w.lost! }), season: pct(sum(weeks.slice(0, i + 1))) };
  });
}

export interface ScoutRow { name: string; number: number; captain: boolean; total: WL; recent: WL | null; singles: WL; doubles: WL; matches: number }

export interface ScoutReport {
  team: string;
  /** Stats run through this week. */
  through: number;
  /** First and last week covered by `recent`, or null when the older issue is missing. */
  recentWeeks: [number, number] | null;
  rows: ScoutRow[];
}

/** How many weeks "recent form" covers. */
export const RECENT_WEEKS = 3;

/**
 * An opponent's players from the same issue as `current`, best record first. Recent form is the
 * difference from the issue RECENT_WEEKS earlier; at the start of the season that base is zero.
 * Players who haven't played a match yet are left out.
 */
export function scoutReport(opponent: string, current: TeamWeek, divisions: DivisionWeek[]): ScoutReport | null {
  const issue = (week: number) => divisions.find((d) => d.season === current.season && d.week === week);
  const div = issue(current.week);
  if (!div) return null;
  const name = fullTeamName(opponent, div.teams.map((t) => t.name));
  const team = div.teams.find((t) => norm(t.name) === norm(name));
  if (!team) return null;

  const baseWeek = current.week - RECENT_WEEKS;
  // Issue N has stats through week N-1, so the week 1 issue (or earlier) means "nothing played yet".
  const base = baseWeek <= 1 ? [] : issue(baseWeek)?.teams.find((t) => t.code === team.code)?.players;
  const recent = (p: Player): WL | null => {
    if (!base) return null;
    const before = base.find((b) => b.number === p.number)?.total ?? { w: 0, l: 0 };
    return { w: p.total.w - before.w, l: p.total.l - before.l };
  };

  // The newsletter always lists a team's captain first on page 10.
  const rows = team.players
    .map((p, i) => ({ name: p.name, number: p.number, captain: i === 0, total: p.total, recent: recent(p), singles: p.singles, doubles: p.doubles, matches: p.matchesPlayed }))
    .filter((p) => p.matches > 0)
    .sort((a, b) => (pct(b.total) ?? -1) - (pct(a.total) ?? -1) || b.matches - a.matches);
  return {
    team: team.name,
    through: current.week - 1,
    recentWeeks: base ? [Math.max(1, baseWeek), current.week - 1] : null,
    rows,
  };
}

type ScheduleWeek = SeasonSchedule["weeks"][number];

/**
 * Another division team's season, since only ours is entered by hand. Dates, venue map and key
 * dates come from our schedule. Each week's match comes from that team's own issues (page 5 for
 * weeks N and N+1, page 2 for last week's result). Weeks no issue covers are filled from the
 * double round robin: the same opponent half a season away, with home and away swapped.
 */
export function teamSchedule(team: string, issues: TeamWeek[], base: SeasonSchedule): SeasonSchedule {
  const sorted = sortWeeks(issues.filter((w) => w.season === base.season));
  const names = sorted.at(-1)?.standings.map((s) => s.team) ?? [];
  const full = (n: string) => fullTeamName(n, names);

  // Every bar is its home team's: learn them from every team's page 5 fixtures.
  const venueOf = new Map<string, string>();
  for (const w of sorted) {
    for (const f of [w.thisWeek, w.nextWeek]) {
      if (f && !("bye" in f)) venueOf.set(norm(f.home ? w.team.name : full(f.opponent)), f.venue);
    }
  }

  const games = new Map<number, { home: boolean; opponent: string; venue?: string } | "bye">();
  for (const w of sorted.filter((w) => norm(w.team.name) === norm(team))) {
    const r = w.lastResult;
    // A result beats the earlier issue's fixture (reschedules), keeping its venue if it agrees.
    if (r) {
      const prev = games.get(r.week);
      const opponent = "bye" in r ? "" : full(r.opponentShort);
      games.set(r.week, "bye" in r ? "bye"
        : { home: r.home, opponent, venue: prev && prev !== "bye" && prev.opponent === opponent ? prev.venue : undefined });
    }
    for (const f of [w.thisWeek, w.nextWeek]) {
      if (f) games.set(f.week, "bye" in f ? "bye" : { home: f.home, opponent: full(f.opponent), venue: f.venue });
    }
  }
  const half = base.weeks.length / 2;
  const weeks: ScheduleWeek[] = [];
  for (const { week, date } of base.weeks) {
    let g = games.get(week);
    const mirror = Number.isInteger(half) ? games.get(week > half ? week - half : week + half) : undefined;
    if (!g && mirror) g = mirror === "bye" ? "bye" : { home: !mirror.home, opponent: mirror.opponent };
    if (!g) continue;
    if (g === "bye") {
      weeks.push({ week, date, bye: true });
      continue;
    }
    const venue = g.venue ?? venueOf.get(norm(g.home ? team : g.opponent)) ?? "";
    weeks.push({ week, date, home: g.home, opponent: g.opponent, venue });
  }
  return { ...base, weeks };
}

/** "Menace 2 Sobriety" -> "menace-2-sobriety", for the ?team= link. */
export const teamSlug = (name: string): string => norm(name).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export interface DivisionPlayer extends Player { team: string; code: string }

/** Every player in the division from the same issue as `current`, for the division-wide table. */
export function divisionPlayers(current: TeamWeek, divisions: DivisionWeek[]): DivisionPlayer[] {
  const div = divisions.find((d) => d.season === current.season && d.week === current.week);
  return (div?.teams ?? []).flatMap((t) => t.players.map((p) => ({ ...p, team: t.name, code: t.code })));
}

