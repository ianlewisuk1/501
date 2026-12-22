import { describe, expect, it } from "vitest";
import { isBanquetIssue, parseBanquet } from "./banquet";
import { loadWorkbook } from "./workbook";

const wb = loadWorkbook("inbox/Fa26banq.xlsx");
const { end, standings, brackets } = parseBanquet(wb);
const div = (d: string) => end.divisions.find((x) => x.division === d)!;

describe("banquet issue", () => {
  it("is told apart from a weekly issue", () => {
    expect(isBanquetIssue(wb)).toBe(true);
    expect(isBanquetIssue(loadWorkbook("fixtures/Fa26wk13.xlsx"))).toBe(false);
    expect(end).toMatchObject({ season: "Fa26", issueDate: "2026-12-12", issue: "JK960" });
    expect(end.divisions.map((d) => d.division).join("")).toBe("ABCDEFGH");
  });

  it("reads each division's final and its write-up from page 1", () => {
    expect(div("C").final).toMatchObject({ champion: "Area 501", score: "13-7" });
    expect(div("C").final.text).toMatch(/^Area rolls to the only perfect season.*in any division\.$/);
    expect(div("B").final.score).toBe("12+-12");
    expect(div("A").final.text).toContain("season/tournament doubles"); // joined across a line break
  });

  it("reads the results page with the bracket parser, scores where the bars were", () => {
    const c = brackets.get("C")!;
    expect(c.semifinals).toEqual([{ venue: "(14-6)", winner: "Area 501" }, { venue: "(14-6)", winner: "Darty Little Secrets" }]);
    // The winner's name wraps across two columns.
    expect(brackets.get("A")!.final).toEqual({ venue: "(13-5)", winner: "The Inflationary Element" });
    expect(standings.get("F")!.map((s) => s.rank)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("reads the awards, leaving out the ones nobody qualified for", () => {
    expect(div("C").awards.singles).toEqual([{ player: "Ian Lewis", team: "Area 501", w: 26, l: 1, value: 0.963 }]);
    expect(div("C").awards.womenAllStarPoints[0]).toEqual({ player: "Olivia Mathews", team: "Darty Little Secrets", asp: 32.5, gamesPlayed: 52, value: 0.625 });
    expect(div("A").awards.womenSingles).toEqual([]);
    expect(div("F").awards.womenSingles).toEqual([]);
    expect(div("F").awards.womenAllStarPoints).toHaveLength(1);
    expect(end.leagueMvp).toEqual({ player: "Matt Dillon", team: "That's What She Said" });
    expect(end.divisions.every((d) => d.teamOfSeason.length === 8 && d.awards.mvp)).toBe(true);
  });

  it("reads who beat each division's best singles player, across the column break", () => {
    expect(div("C").beatTheBest).toEqual([{ player: "Ian Lewis", team: "Area 501", by: [{ game: "301", player: "Olivia Mathews", week: 3 }] }]);
    // B lists its women's winner too, and that answer carries on in the right-hand column.
    expect(div("B").beatTheBest.map((b) => [b.player, b.by.length])).toEqual([["Tommy Gelhar", 3], ["Jessica Dreyer", 9]]);
    expect(div("B").beatTheBest[1].by.at(-1)).toEqual({ game: "cricket", player: "Ed Grubb", week: 13 });
  });

  it("keeps the regular season's perfect throws apart from the tournament's", () => {
    const count = (list: typeof end.perfectThrows, kind: string) => list.filter((t) => t.kind === kind).length;
    expect([count(end.perfectThrows, "9-Marks"), count(end.perfectThrows, "Ton-80s"), count(end.perfectThrows, "6-Bulls")]).toEqual([43, 25, 1]);
    expect([count(end.tournamentThrows, "9-Marks"), count(end.tournamentThrows, "Ton-80s")]).toEqual([15, 3]);
    expect(end.tournamentThrows).toHaveLength(18);
    expect(end.tournamentThrows[0]).toMatchObject({ player: "Rick de Mattos", team: "Outlaw Arrows", dates: ["2026-11-18", "2026-11-18"] });
  });

  it("carries no phone numbers or email addresses", () => {
    const text = JSON.stringify(end);
    expect(text).not.toMatch(/\d{3}-\d{3}-\d{4}/);
    expect(text).not.toMatch(/\w@\w/);
  });
});
