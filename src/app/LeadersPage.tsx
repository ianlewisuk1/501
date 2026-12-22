/** Every player in the league, one category at a time: the divisions' Players tab with all of them together. */
import { useMemo } from "react";
import type { LeagueWeek } from "../parser/types";
import { playerHonors } from "./honors";
import type { DivisionPlayer } from "./model";
import { useMyTeams } from "./myTeam";
import { PlayerBoard } from "./PlayerBoard";
import type { SeasonData } from "./store";
import { NewsletterLink, PageHead, useBlackStatusBar } from "./ui";

export function LeadersPage({ data, issue }: { data: SeasonData; issue: LeagueWeek }) {
  const players = useMemo<DivisionPlayer[]>(
    () => issue.divisions.flatMap((d) => d.teams.flatMap((t) => t.players.map((p) => ({ ...p, team: t.name, code: t.code })))), [issue]);
  const { picked } = useMyTeams();
  useBlackStatusBar();
  return (
    <main className="division-page leaders-page">
      <PageHead chalk title="League Leaders" />
      <p className="tab-note">Through week {issue.week - 1}. Tap a player for their whole season. Divisions play at different levels, so records don't compare directly.</p>
      <PlayerBoard division={null} players={players} mine={picked?.team ?? null} week={issue.week} honors={(p) => playerHonors(issue, data.end, p.name, p.team)} />
      <footer className="muted small"><NewsletterLink /></footer>
    </main>
  );
}
