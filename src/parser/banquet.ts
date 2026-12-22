/**
 * The banquet issue ("Fa26banq.xlsx"): the season's last newsletter, out after the tournament
 * finals. It isn't another week. It carries the tournament's results, the season awards, the
 * editor's all-star picks, the final trophy darts and perfect throws, and the final player stats,
 * which can correct the tournament issue's. Its sheets are named "Fa26-Banq-Pg1" on, and its pages
 * are nothing like a weekly issue's, so every sheet is found by its text.
 *
 * The calendar page's phone numbers and emails are deliberately not read.
 */
import type * as XLSX from "xlsx";
import { parseBrackets } from "./bracket";
import { firstLast, norm } from "./names";
import { divisionTeams } from "./page10";
import { divisionRecords, tournamentThrows, seasonThrows, type DivisionNames } from "./records";
import { resolveTeam } from "./resolve";
import { round4, Sheet, str } from "./sheet";
import type { SeasonPick, Award, BeatenBy, Bracket, SeasonAwards, SeasonEnd, Standing } from "./types";

const SHEET = /^(\w+?)-Banq-Pg\d+$/;

export const isBanquetIssue = (wb: XLSX.WorkBook): boolean => SHEET.test(wb.SheetNames[0] ?? "");

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** "... for the Banquet, Saturday, December 12, 2026    Issue #JK960" */
function issueLine(pg1: Sheet): { issueDate: string; issue: string } {
  for (let r = 1; r <= 5; r++) {
    for (const v of pg1.row(r)) {
      const m = str(v).match(/(\w+) (\d{1,2}), (\d{4})\s+Issue #(\w+)/);
      if (m) {
        const month = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) + 1;
        return { issueDate: `${m[3]}-${String(month).padStart(2, "0")}-${m[2].padStart(2, "0")}`, issue: m[4] };
      }
    }
  }
  throw new Error("Banquet issue: no issue line on page 1");
}

/** Final standings: two divisions side by side, headed `"C" Division` in columns D and O. */
function finalStandings(ws: Sheet): Map<string, Standing[]> {
  const out = new Map<string, Standing[]>();
  const sides = [
    { head: "D", mark: "A", rank: "B", team: "C", champ: "E", w: "G", l: "H", pts: "I" },
    { head: "O", mark: "L", rank: "M", team: "N", champ: "P", w: "R", l: "S", pts: "T" },
  ];
  for (const c of sides) {
    for (let r = 1; r <= ws.maxRow; r++) {
      const division = str(ws.get(c.head, r)).trim().match(/^"([A-Z])" Division$/)?.[1];
      if (!division) continue;
      const list: Standing[] = [];
      for (let k = r + 1; typeof ws.get(c.w, k) === "number"; k++) {
        const mark = str(ws.get(c.champ, k)).trim() === "G" ? "G" : str(ws.get(c.mark, k)).trim();
        const rank = ws.get(c.rank, k);
        list.push({
          // Clinched rows (C, D) carry a letter in place of their rank: place by position.
          rank: typeof rank === "number" ? rank : list.length + 1,
          team: str(ws.get(c.team, k)).trim(),
          wins: ws.get(c.w, k) as number, losses: ws.get(c.l, k) as number, points: ws.get(c.pts, k) as number,
          ...(mark === "G" || mark === "C" || mark === "D" ? { clinched: mark } : {}),
        });
      }
      out.set(division, list);
    }
  }
  return out;
}

/** Page 1's "Tournament winners": each division's champion, the final's score, and the editor's write-up. */
function winners(pg1: Sheet): Map<string, { champion: string; score: string; text: string }> {
  const out = new Map<string, { champion: string; score: string; text: string }>();
  const start = pg1.findRow("A", (v) => norm(v) === "tournament winners") ?? pg1.maxRow;
  const end = pg1.findRow("A", (v) => norm(v) === "regular season winners") ?? pg1.maxRow;
  let open: { champion: string; score: string; text: string } | null = null;
  for (let r = start + 1; r < end; r++) {
    const m = str(pg1.get("B", r)).match(/^"([A-Z])" Division - (.+?)\s+\(([^)]+)\)\s*$/);
    if (m) out.set(m[1], open = { champion: m[2], score: m[3], text: "" });
    else if (open) open.text = `${open.text} ${str(pg1.get("C", r)).trim()}`.trim().replace(/\/ /g, "/"); // "season/" wraps onto "tournament"
  }
  return out;
}

/**
 * Page 6's awards, two lists side by side: singles win % (B to G) and all-star average (K to P).
 * Each has a `"C" Division` heading then a `Women - "C" Division` one, with the winner (or tied
 * winners) in the rows under it.
 */
function awards(ws: Sheet, teamsOf: (d: string) => string[]): Map<string, Omit<SeasonAwards, "mvp">> {
  const out = new Map<string, Omit<SeasonAwards, "mvp">>();
  const of = (d: string) => {
    if (!out.has(d)) out.set(d, { singles: [], allStarPoints: [], womenSingles: [], womenAllStarPoints: [] });
    return out.get(d)!;
  };
  const end = ws.findRow("A", (v) => /^the players who beat/i.test(str(v))) ?? ws.maxRow + 1;
  for (const [head, player, team, a, b, c, open, women] of [
    ["B", "C", "D", "E", "F", "G", "singles", "womenSingles"], ["K", "L", "M", "N", "O", "P", "allStarPoints", "womenAllStarPoints"],
  ] as const) {
    let into: { list: Award[]; division: string } | null = null;
    for (let r = 1; r < end; r++) {
      const text = str(ws.get(head, r)).trim();
      if (text) {
        const m = text.match(/^(Women.*- )?"([A-Z])" Division$/);
        into = m ? { list: of(m[2])[m[1] ? women : open], division: m[2] } : null;
        continue;
      }
      const code = str(ws.get(team, r)).match(/^[A-Z]\d+\/\s*(.+)$/);
      if (!into || !code) continue;
      const n = (col: string) => ws.get(col, r) as number;
      into.list.push({
        player: str(ws.get(player, r)).trim(),
        team: resolveTeam(code[1], teamsOf(into.division)) ?? code[1],
        ...(open === "singles" ? { w: n(a), l: n(b) } : { asp: n(a), gamesPlayed: n(b) }),
        value: round4(ws.get(c, r))!,
      });
    }
  }
  return out;
}

/**
 * Page 6's "The players who beat the singles %-age winners": a question naming the winner, then who
 * beat them "in 301:" and "in cricket:", with weeks. It runs down column A, and the last answer
 * carries on at the foot of the right-hand column (J, wrapping into P).
 */
function beatTheBest(ws: Sheet, teamsOf: (d: string) => string[]): Map<string, { player: string; team: string; by: BeatenBy[] }[]> {
  const out = new Map<string, { player: string; team: string; by: BeatenBy[] }[]>();
  const start = ws.findRow("A", (v) => /^the players who beat/i.test(str(v)));
  if (!start) return out;
  const left: string[] = [];
  const right: string[] = [];
  for (let r = start + 1; r <= ws.maxRow; r++) {
    const a = str(ws.get("A", r));
    if (!/^Page \d+$/.test(a.trim())) left.push(a);
    const j = str(ws.get("J", r));
    if (right.length || /^\s*in (301|cricket):/.test(j)) right.push(j, str(ws.get("P", r)));
  }
  const text = [...left, ...right].join(" ").replace(/\s+/g, " ");
  for (const m of text.matchAll(/Who beat (.+?) of (.+?) in ([A-Z]) division\?(.*?)(?=Who beat |$)/g)) {
    const by = [...m[4].matchAll(/in (301|cricket):(.*?)(?=in (?:301|cricket):|$)/g)].flatMap((g) =>
      [...g[2].matchAll(/([^,()]+?) \(wk\.\s*(\d+)\)/g)].map((x) => ({ game: g[1] as BeatenBy["game"], player: x[1].trim(), week: Number(x[2]) })));
    if (!out.has(m[3])) out.set(m[3], []);
    out.get(m[3])!.push({ player: m[1], team: resolveTeam(m[2], teamsOf(m[3])) ?? m[2], by });
  }
  return out;
}

/** Page 9: the editor's MVPs and all-star teams, with his line on each player. */
function editorsPicks(ws: Sheet, teamsOf: (d: string) => string[]) {
  const mvps = new Map<string, { player: string; team: string }>();
  const teamOfSeason = new Map<string, SeasonPick[]>();
  let leagueMvp: SeasonEnd["leagueMvp"] = null;
  const end = ws.findRow("A", (v) => norm(v) === "quick stat tidbits") ?? ws.maxRow + 1;
  for (const [a, b, c] of [["A", "B", "C"], ["F", "G", "H"]] as const) {
    let division: string | null = null;
    for (let r = 1; r < end; r++) {
      const first = str(ws.get(a, r)).trim();
      const second = str(ws.get(b, r)).trim();
      const third = str(ws.get(c, r)).trim();
      const mvp = first.match(/^([A-Z]) Division$/);
      const all = first.match(/^All of RDL\s+--\s+(.+?)\s+--\s+(.+)$/);
      const head = first.match(/^"([A-Z])" Division$/);
      if (mvp && second) mvps.set(mvp[1], { player: second, team: resolveTeam(third, teamsOf(mvp[1])) ?? third });
      else if (all) leagueMvp = { player: all[1], team: all[2].trim() };
      else if (head) teamOfSeason.set(division = head[1], []);
      else if (division && first && second) {
        teamOfSeason.get(division)!.push({ player: first, team: resolveTeam(second, teamsOf(division)) ?? second, note: third });
      }
    }
  }
  return { mvps, teamOfSeason, leagueMvp };
}

/** A line of the printed leaderboards (pages 22 to 31), only used to check our own figures. */
export interface PrintedLine { table: string; code: string; player: string | null; a: number; b: number }

/**
 * The league-wide player tables (pages 26 to 29) and the team tables (30 and 31): two a page, each
 * with its title over the name column, then name, team code, two counts and the figure.
 */
export function printedLeaders(wb: XLSX.WorkBook): PrintedLine[] {
  const out: PrintedLine[] = [];
  for (const n of wb.SheetNames) {
    const ws = new Sheet(wb.Sheets[n]);
    if (!/League-Wide|\(League-wide\)|\(by team\)/i.test(str(ws.get("C", 1)))) continue;
    for (const [name, team, a, b] of [["C", "D", "E", "F"], ["L", "M", "N", "O"]] as const) {
      let table = "";
      for (let r = 2; r <= ws.maxRow; r++) {
        const text = str(ws.get(name, r)).trim();
        if (/(Percentages?|Averages)$/.test(text)) { table = text.replace(/s$/, ""); continue; }
        const x = ws.get(a, r), y = ws.get(b, r);
        if (!table || typeof x !== "number" || typeof y !== "number") continue;
        const asTeam = text.match(/^([A-Z]\d+)\//);
        const code = str(ws.get(team, r)).match(/^([A-Z]\d+)\//);
        if (asTeam) out.push({ table, code: asTeam[1], player: null, a: x, b: y });
        else if (code && text.includes(",")) out.push({ table, code: code[1], player: firstLast(text), a: x, b: y });
      }
    }
  }
  return out;
}

/** What the season's last newsletter says, plus the parts only used to check it (standings, bracket). */
export function parseBanquet(wb: XLSX.WorkBook): { end: SeasonEnd; standings: Map<string, Standing[]>; brackets: Map<string, Bracket> } {
  const season = wb.SheetNames[0].match(SHEET)?.[1];
  if (!season) throw new Error(`Not a banquet issue: ${wb.SheetNames[0]}`);
  const sheets = wb.SheetNames.map((n) => new Sheet(wb.Sheets[n]));
  const find = (what: string, text: RegExp): Sheet => {
    const hit = sheets.find((s) => [1, 2, 3].some((r) => s.row(r).some((v) => text.test(str(v)))));
    if (!hit) throw new Error(`Banquet issue: no ${what} page`);
    return hit;
  };
  const pg1 = sheets[0];
  const info = issueLine(pg1);
  const year = info.issueDate.slice(2, 4);
  const standings = finalStandings(find("standings", /^FINAL.*TEAM STANDINGS/i));
  const divisions = [...standings.keys()].sort();
  const teamsOf = (d: string) => (standings.get(d) ?? []).map((s) => s.team);

  const stats = new Map(divisions.map((d) => {
    const ws = sheets.find((s) => s.findRow("B", (v) => new RegExp(`^${d}\\d+/ `).test(str(v))) !== null && /matches played/i.test(str(s.get("AA", 1))));
    if (!ws) throw new Error(`Banquet issue: no ${d} Division statistics`);
    return [d, divisionTeams(ws, d).map((t) => ({ ...t, name: resolveTeam(t.name, teamsOf(d)) ?? t.name }))] as const;
  }));
  const names: DivisionNames[] = divisions.map((d) => ({
    division: d, teams: teamsOf(d), players: stats.get(d)!.flatMap((t) => t.players.map((p) => p.name)),
  }));

  const darts = find("trophy darts", /TROPHY DART AWARDS/i);
  const records = divisionRecords(darts, names, year);
  const won = winners(pg1);
  const awardsPage = find("awards", /Individual Season-Long Awards/i);
  const given = awards(awardsPage, teamsOf);
  const beaten = beatTheBest(awardsPage, teamsOf);
  const picks = editorsPicks(find("all-star picks", /ALL-STAR TEAM PICKS/i), teamsOf);
  const end: SeasonEnd = {
    season, ...info,
    leagueMvp: picks.leagueMvp,
    divisions: divisions.map((d) => ({
      division: d,
      final: { ...won.get(d)!, champion: resolveTeam(won.get(d)!.champion, teamsOf(d)) ?? won.get(d)!.champion },
      awards: { ...given.get(d)!, mvp: picks.mvps.get(d) ?? null },
      teamOfSeason: picks.teamOfSeason.get(d) ?? [],
      beatTheBest: beaten.get(d) ?? [],
      teams: stats.get(d)!,
      records: records.get(d) ?? [],
    })),
    perfectThrows: seasonThrows(darts, names, year),
    tournamentThrows: tournamentThrows(darts, names, year),
  };
  // The results page is laid out like the bracket, with each game's score where its bar was.
  const brackets = parseBrackets(find("tournament results", /DIVISIONAL TOURNAMENT RESULTS/i), teamsOf, info.issueDate.slice(0, 4));
  return { end, standings, brackets };
}
