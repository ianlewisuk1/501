export type WL = { w: number; l: number };

export type Fixture =
  | null
  | { week: number; bye: true }
  | { week: number; home: boolean; opponent: string; venue: string };

export interface Standing {
  rank: number;
  team: string;
  wins: number;
  losses: number;
  points: number;
  /** Page 2's column B marker, only once set: G = division champion, C = clinched top two, D = clinched bottom two. */
  clinched?: "G" | "C" | "D";
}

export interface MatchResult {
  week: number;
  date: string;
  opponentShort: string;
  home: boolean;
  score: { us: number; them: number };
  gamesWon: { singles301: number; singlesCricket: number; doublesCricket: number; doubles501: number };
  tiebreaker1001: "W" | "L" | null;
  allStarPoints: number;
  shortHanded: string | null;
  penalties: string | null;
}

export type LastResult = null | { week: number; date: string; bye: true } | MatchResult;

export interface Player {
  number: number;
  name: string;
  singles: WL;
  doubles: WL;
  total: WL;
  singles301: WL;
  singlesCricket: WL;
  doublesCricket: WL;
  doubles501: WL;
  tiebreaker: WL;
  allStarPoints: number;
  gamesPlayed: number;
  aspAverage: number | null;
  matchesPlayed: number;
}

export interface WinPctRow {
  rank: number;
  player: string;
  w: number;
  l: number;
  pct: number;
}

export interface AspRow {
  rank: number;
  player: string;
  asp: number;
  gamesPlayed: number;
  average: number;
}

export interface HotDart {
  players: string[];
  feat: string;
}

export interface TrophyDart {
  category: string;
  value: string;
  date: string | null;
  players: string[];
}

export interface TeamWeek {
  season: string;
  week: number;
  issueDate: string;
  issue: string;
  team: { name: string; division: string; code: string };
  standings: Standing[];
  lastResult: LastResult;
  thisWeek: Fixture;
  nextWeek: Fixture;
  prediction: null | { featured: boolean; text: string };
  headline: string | null;
  players: Player[];
  leaderboards: {
    singles: WinPctRow[];
    singlesPlusDoubles: WinPctRow[];
    allStarAverage: AspRow[];
  };
  hotDarts: HotDart[];
  trophyDarts: TrophyDart[];
  perfectThrows: string[];
}

/** One team's block on Pg10{division}. */
export interface DivisionTeam {
  code: string; // "C7"
  name: string; // "Menace 2 Sobriety"
  players: Player[];
}

/** Every team's player stats for one issue, written beside week-NN.json for scouting. */
export interface DivisionWeek {
  season: string;
  week: number;
  division: string;
  teams: DivisionTeam[];
}

// ---- League-wide issue (every division), one file per newsletter ----

/** One team's line in a page 2 result. */
export interface MatchSide {
  team: string; // full standings name, or page 2's text when it can't be resolved
  short: string; // page 2's short name ("Pints")
  score: number | null; // null when the scoresheet hadn't arrived
  gamesWon: MatchResult["gamesWon"] | null; // null for a forfeit or a missing scoresheet
  tiebreaker1001: "W" | "L" | null;
  allStarPoints: number;
  shortHanded: string | null;
  penalties: string | null;
}

export interface Match {
  away: MatchSide;
  home: MatchSide;
  /** Page 2's note in place of game counts: "match forfeited", "scoresheet not received by press time". */
  note?: string;
}

export interface Matchup {
  away: string;
  home: string;
  venue: string;
  /** A make-up match on another day ("Still Hump'N @ Darty Little Secrets (Aug. 30th, Brass Tap 5&6)"). */
  date?: string;
}

/** One week's matches for a division, as page 5 lists them. */
export interface Round {
  week: number;
  matches: Matchup[];
  byes: string[];
}

/** One holder of a divisional trophy dart record. Ties list several. */
export interface RecordHolder {
  players: string[];
  team: string;
  date: string | null;
}

export interface TrophyRecord {
  category: string; // "Fast Singles 301"
  value: string; // "9 darts"
  holders: RecordHolder[];
}

export interface DivisionHotDart {
  players: string[]; // a whole-team feat lists the newsletter's short names ("Mike J.")
  team: string;
  feat: string; // "15-dart 301", "6.5 ASPs"
}

export interface PerfectThrow {
  kind: string; // "9-Marks", "Ton-80s", "6-Bulls"
  player: string;
  team: string;
  division: string | null;
  dates: string[];
}

/** The newsletter editor's pick for one of this week's matches (page 5, "Predictions for the week"). */
export interface Pick {
  away: string;
  home: string;
  /** A featured match, written up in prose; otherwise a line in the "remaining matches" list. */
  featured: boolean;
  /** The whole write-up, or the score line ("Mulligans Mafia 15, Still Hump'N 9"). */
  text: string;
  /** The sentence that makes the call ("Have to go Element, 13-11."), or the score line; null when one write-up covers several matches. */
  call: string | null;
  /** How many matches the write-up covers (1 unless the editor took a few together). */
  together: number;
}

export interface LeagueDivision {
  division: string;
  headline: string | null;
  /** The last issue's "title possibilities" for tonight (page 5), in the editor's words; absent in other issues. */
  titleRace?: string;
  standings: Standing[];
  /** Page 2's results; null in the week 1 issue. */
  results: { week: number; date: string; matches: Match[]; byes: string[] } | null;
  thisWeek: Round | null;
  nextWeek: Round | null;
  teams: DivisionTeam[];
  records: TrophyRecord[];
  hotDarts: DivisionHotDart[];
  /** The editor's picks for this issue's matches (thisWeek). Missing in data parsed before 2026-11-05. */
  picks?: Pick[];
  /** The divisional tournament bracket, printed in the regular season's last two issues. */
  bracket?: Bracket;
}

/** One first-round line: a seed (null for the bye) and the team once it's locked in. */
export interface BracketSlot { seed: number | null; team: string | null }
/** A bracket match: its bar, and the team that went through once the newsletter writes it in. */
/** `score` is never parsed: it comes from the hand-entered bracket.json, as printed ("13-3", "12+-12", "forfeit"). */
export interface BracketMatch { venue: string | null; winner: string | null; score?: string | null }
/**
 * Eight first-round slots, top to bottom: slots 0-1 meet in quarterfinal 0, and so on; the winners
 * of quarterfinals 0-1 meet in semifinal 0, of 2-3 in semifinal 1.
 */
export interface Bracket {
  dates: { quarterfinals: string | null; semifinals: string | null; final: string | null };
  slots: BracketSlot[];
  quarterfinals: BracketMatch[];
  semifinals: BracketMatch[];
  final: BracketMatch;
}

export interface LeagueWeek {
  season: string;
  week: number;
  issueDate: string;
  issue: string;
  divisions: LeagueDivision[];
  perfectThrows: PerfectThrow[];
}

// ---- The season's last newsletter (the banquet issue), one per season: data/{season}/season-end.json ----

/** A season-long award: a singles record (`w`, `l`, `value` = win %), or an all-star average (`asp`, `gamesPlayed`, `value` = average). */
export interface Award { player: string; team: string; w?: number; l?: number; asp?: number; gamesPlayed?: number; value: number }

/** A division's awards. A list has several names when they tied, and none when nobody qualified. */
export interface SeasonAwards {
  singles: Award[];
  allStarPoints: Award[];
  womenSingles: Award[];
  womenAllStarPoints: Award[];
  /** The editor's pick. */
  mvp: { player: string; team: string } | null;
}

/** One of the editor's "divisional all-star team picks" (shown as his Team of the Season; nothing to do with all-star points), with his line on them. */
export interface SeasonPick { player: string; team: string; note: string }

/** A game someone won off a division's singles winner. */
export interface BeatenBy { game: "301" | "cricket"; player: string; week: number }

export interface SeasonEndDivision {
  division: string;
  /** The tournament's winner, the final's score as printed ("13-7", "12+-12"), and the editor's write-up. */
  final: { champion: string; score: string; text: string };
  awards: SeasonAwards;
  teamOfSeason: SeasonPick[];
  /** Everyone who beat the division's singles winner (B's women's winner is listed too), from page 6. */
  beatTheBest: { player: string; team: string; by: BeatenBy[] }[];
  /** Final player stats and trophy darts: they win over the last weekly issue's. */
  teams: DivisionTeam[];
  records: TrophyRecord[];
}

export interface SeasonEnd {
  season: string;
  issueDate: string;
  issue: string;
  leagueMvp: { player: string; team: string } | null;
  divisions: SeasonEndDivision[];
  /** The regular season's, final. */
  perfectThrows: PerfectThrow[];
  tournamentThrows: PerfectThrow[];
}
