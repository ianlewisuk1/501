/** The league's own darts scorer, a separate app at its own address (the `dart-scorer` repo). */
export const SCORER_URL = "https://scorer.raleighdarts.com";

/**
 * The way to the scorer, worded as what it does ("Keep score", owner, 2026-12-22: "Scorer" told
 * nobody anything). `lander`: a row under "Your team", the same shape, naming the games. `desk`: a
 * button in the wide lander's menu bar. `bar`: a small icon over its words in every other page's
 * site bar. Opens in the same tab: the scorer is a full-screen app and Back comes home.
 */
export function ScorerLink({ place }: { place: "lander" | "desk" | "bar" }) {
  return (
    <a className={`scorer-link ${place}${place === "lander" ? " quick-row" : ""}`} href={SCORER_URL} title="Keep score with the RDL darts scorer">
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
        <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2" />
        <circle cx="12" cy="12" r="4.5" fill="none" stroke="currentColor" strokeWidth="2" />
        <circle cx="12" cy="12" r="1.4" fill="currentColor" />
      </svg>
      <span className={place === "lander" ? "quick-name" : undefined}>Keep score</span>
      {place === "lander" && <span className="quick-label">301, 501, cricket</span>}
    </a>
  );
}
