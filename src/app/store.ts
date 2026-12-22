/**
 * League data, loaded on demand: each data/{season}/league-week-NN.json is its own chunk, so the
 * page only downloads the season it shows. The schedule and news are small and bundled.
 */
import { useEffect, useState } from "react";
import type { LeagueWeek, SeasonEnd } from "../parser/types";
import type { NewsItem, SeasonSchedule } from "./model";
import type { Venue } from "../parser/venueMatch";
import { withSeasonEnd, type BracketFile } from "./league";

const leagueFiles = import.meta.glob<LeagueWeek>("../../data/*/league-week-*.json", { import: "default" });
// The season's last newsletter (the banquet issue): awards, write-ups and final stats, once it is out.
const endFiles = import.meta.glob<SeasonEnd>("../../data/*/season-end.json", { import: "default" });
const scheduleFiles = import.meta.glob<SeasonSchedule>("../../data/*/schedule.json", { eager: true, import: "default" });
const newsFiles = import.meta.glob<NewsItem[]>("../../data/news.json", { eager: true, import: "default" });
const bracketFiles = import.meta.glob<BracketFile>("../../data/*/bracket.json", { eager: true, import: "default" });
const venueFiles = import.meta.glob<Venue[]>("../../data/*/venues.json", { eager: true, import: "default" });

export interface SeasonData {
  season: string;
  /** Every parsed issue this season, oldest first. */
  issues: LeagueWeek[];
  /** Hand-entered season schedule (dates, venues' map queries, key dates), if there is one. */
  schedule: SeasonSchedule | undefined;
  news: NewsItem[];
  /** The league's directory of host bars, read from the season's first issue (for map links). */
  venues: Venue[] | undefined;
  /** Hand-entered tournament seeds and winners (data/{season}/bracket.json), if any. */
  bracket?: BracketFile;
  /** The banquet issue, once the season is over. Its final stats are already in the newest issue here. */
  end?: SeasonEnd;
}

const TERMS = ["Wi", "Sp", "Su", "Fa"];
/** "Sp27" sorts after "Fa26". */
const seasonOrder = (s: string) => Number(s.slice(2)) * 10 + TERMS.indexOf(s.slice(0, 2));

const refs = Object.keys(leagueFiles).map((path) => {
  const m = path.match(/data\/(\w+)\/league-week-(\d+)\.json$/)!;
  return { season: m[1], week: Number(m[2]), path };
});

export const latestSeason: string | undefined = [...new Set(refs.map((r) => r.season))].sort((a, b) => seasonOrder(a) - seasonOrder(b)).at(-1);

const cache = new Map<string, Promise<SeasonData>>();

const loadEnd = (season: string): Promise<SeasonEnd | undefined> =>
  Object.entries(endFiles).find(([path]) => path.includes(`/data/${season}/`))?.[1]() ?? Promise.resolve(undefined);

const assemble = (season: string, issues: LeagueWeek[], end: SeasonEnd | undefined): SeasonData => ({
  season,
  end,
  issues: withSeasonEnd(issues.sort((a, b) => a.issueDate.localeCompare(b.issueDate)), end),
  schedule: Object.values(scheduleFiles).find((s) => s.season === season),
  news: Object.values(newsFiles).flat(),
  venues: Object.entries(venueFiles).find(([path]) => path.includes(`/data/${season}/`))?.[1],
  bracket: Object.values(bracketFiles).find((b) => b.season === season),
});

const files = (season: string) => refs.filter((r) => r.season === season).sort((a, b) => a.week - b.week);

/** Every issue of a season. */
export function loadSeason(season = latestSeason): Promise<SeasonData | null> {
  if (!season) return Promise.resolve(null);
  let p = cache.get(season);
  if (!p) {
    p = Promise.all([Promise.all(files(season).map((r) => leagueFiles[r.path]())), loadEnd(season)]).then(([issues, end]) => assemble(season, issues, end));
    cache.set(season, p);
  }
  return p;
}

/** Just the newest issue: enough for the league and division pages. */
async function loadLatest(season = latestSeason): Promise<SeasonData | null> {
  const last = season ? files(season).at(-1) : undefined;
  if (!last) return null;
  const [issue, end] = await Promise.all([leagueFiles[last.path](), loadEnd(season!)]);
  return assemble(season!, [issue], end);
}

/**
 * The latest season's data, or undefined while it loads (null if there's none). With `full` false
 * it hands over the newest issue first and the whole season once that arrives.
 */
export function useSeason(full: boolean): SeasonData | null | undefined {
  const [data, setData] = useState<{ data: SeasonData | null; complete: boolean } | undefined>(undefined);
  useEffect(() => {
    let live = true;
    if (!full) loadLatest().then((d) => live && setData((cur) => cur?.complete ? cur : { data: d, complete: false }));
    loadSeason().then((d) => live && setData({ data: d, complete: true }));
    return () => { live = false; };
  }, [full]);
  if (!data || (full && !data.complete)) return undefined;
  return data.data;
}
