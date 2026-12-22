/**
 * What a player has won in a season: the awards, the editor's picks, trophy darts and perfect
 * throws. Each honor carries its season and its kind, so a player's page covering several seasons
 * can count them ("Team of the Season" ×5) by joining these lists.
 */
import { playerKey } from "../parser/names";
import type { LeagueWeek, SeasonEnd } from "../parser/types";

export type HonorKind =
  | "team-of-the-season" | "mvp" | "league-mvp"
  | "singles" | "all-star-points" | "women-singles" | "women-all-star-points"
  | "trophy-dart" | "perfect-throw" | "tournament-perfect-throw";

export interface Honor {
  season: string;
  division: string;
  kind: HonorKind;
  /** "Kilt's Team of the Season", "Fast Singles 301, 9 darts", "Ton-80". */
  label: string;
  /** How many of this honor (perfect throws can repeat). */
  count: number;
}

/** `team` keeps two players of the same name apart (there is a Mike Jones in A and in G). */
export function playerHonors(issue: LeagueWeek, end: SeasonEnd | undefined, name: string, team: string): Honor[] {
  const season = issue.season;
  const me = playerKey(name);
  const is = (p: { player: string; team: string } | null | undefined) => !!p && p.team === team && playerKey(p.player) === me;
  const out: Honor[] = [];
  const add = (division: string, kind: HonorKind, label: string, count = 1) => out.push({ season, division, kind, label, count });

  if (end?.season === season) {
    if (is(end.leagueMvp)) add(end.divisions.find((d) => is(d.awards.mvp))?.division ?? "", "league-mvp", "Kilt's league MVP");
    for (const d of end.divisions) {
      const a = d.awards;
      if (is(a.mvp)) add(d.division, "mvp", `Kilt's ${d.division} Division MVP`);
      if (d.teamOfSeason.some(is)) add(d.division, "team-of-the-season", "Kilt's Team of the Season");
      if (a.singles.some(is)) add(d.division, "singles", `Best singles record in ${d.division}`);
      if (a.allStarPoints.some(is)) add(d.division, "all-star-points", `Best all-star points average in ${d.division}`);
      if (a.womenSingles.some(is)) add(d.division, "women-singles", `Women's best singles record in ${d.division}`);
      if (a.womenAllStarPoints.some(is)) add(d.division, "women-all-star-points", `Women's best all-star points average in ${d.division}`);
    }
  }
  // A sub can hold another division's record, so every division is searched.
  for (const d of issue.divisions) {
    for (const r of d.records) {
      if (r.holders.some((h) => h.team === team && h.players.some((p) => playerKey(p) === me))) add(d.division, "trophy-dart", `${d.division} trophy dart: ${r.category}, ${r.value}`);
    }
  }
  const throws = (list: LeagueWeek["perfectThrows"], kind: HonorKind, where: string) => {
    for (const t of list) if (is(t)) add(t.division ?? "", kind, `${t.kind.replace(/s$/, "")}${where}`, Math.max(1, t.dates.length));
  };
  throws(issue.perfectThrows, "perfect-throw", "");
  if (end?.season === season) throws(end.tournamentThrows, "tournament-perfect-throw", " in the tournament");
  return out;
}

/** "Ton-80", or "9-Mark ×3" for a repeat. */
export const honorText = (h: Honor) => (h.count > 1 ? `${h.label} ×${h.count}` : h.label);
