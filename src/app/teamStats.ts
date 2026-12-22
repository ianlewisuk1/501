/** A team's season figures, added up from its players, and where they place it. */
import type { LeagueWeek, Player, WL } from "../parser/types";

export interface TeamStats {
  singles: WL; doubles: WL; total: WL;
  allStarPoints: number;
  gamesPlayed: number;
}

/**
 * Added up the newsletter's way: a doubles game counts once for the team's doubles record, but for
 * both partners in the overall record and in games played.
 */
export function teamStats(players: Player[]): TeamStats {
  const add = (f: (p: Player) => WL): WL => players.reduce((t, p) => ({ w: t.w + f(p).w, l: t.l + f(p).l }), { w: 0, l: 0 });
  const pairs = add((p) => p.doubles);
  return {
    singles: add((p) => p.singles),
    doubles: { w: pairs.w / 2, l: pairs.l / 2 },
    total: add((p) => p.total),
    allStarPoints: players.reduce((n, p) => n + p.allStarPoints, 0),
    gamesPlayed: players.reduce((n, p) => n + p.gamesPlayed, 0),
  };
}

export interface TeamStatLine { label: string; value: number; kind: "pct" | "average"; inDivision: number; inLeague: number }

const rate = (r: WL) => (r.w + r.l ? r.w / (r.w + r.l) : null);
const MEASURES: { label: string; kind: "pct" | "average"; of: (s: TeamStats) => number | null }[] = [
  { label: "Overall", kind: "pct", of: (s) => rate(s.total) },
  { label: "Singles", kind: "pct", of: (s) => rate(s.singles) },
  { label: "Doubles", kind: "pct", of: (s) => rate(s.doubles) },
  { label: "All-Star Points Per Game", kind: "average", of: (s) => (s.gamesPlayed ? s.allStarPoints / s.gamesPlayed : null) },
];

/** Each figure with its place in the division and the league (level teams share a place). */
export function teamStatLines(issue: LeagueWeek, division: string, team: string): TeamStatLine[] {
  const all = issue.divisions.flatMap((d) => d.teams.map((t) => ({ division: d.division, team: t.name, stats: teamStats(t.players) })));
  const me = all.find((t) => t.division === division && t.team === team);
  if (!me) return [];
  return MEASURES.flatMap(({ label, kind, of }) => {
    const value = of(me.stats);
    if (value === null) return [];
    const place = (list: typeof all) => 1 + list.filter((t) => (of(t.stats) ?? -1) > value + 1e-9).length;
    return [{ label, kind, value, inDivision: place(all.filter((t) => t.division === division)), inLeague: place(all) }];
  });
}
