/** The league's own darts scorer, a separate app at its own address (the `dart-scorer` repo). */
export const SCORER_URL = "https://scorer.raleighdarts.com";

/**
 * The way to the scorer: a solid dartboard-red button, "Try our scoring app" (owner, 2026-12-22),
 * the only red button on the site. `lander`: top left on phones, on two lines so it clears the
 * logo. `desk`: in the wide lander's menu bar. `bar`: a small red target over "Scoring app" in
 * every other page's site bar. Opens in the same tab: the scorer is a full-screen app and Back
 * comes home.
 */
export function ScorerLink({ place }: { place: "lander" | "desk" | "bar" }) {
  return (
    <a className={`scorer-link ${place}`} href={SCORER_URL} aria-label="Try our scoring app" title="Try our scoring app">
      {place === "bar" && (
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2.4" />
          <circle cx="12" cy="12" r="4.5" fill="none" stroke="currentColor" strokeWidth="2.4" />
          <circle cx="12" cy="12" r="1.4" fill="currentColor" />
        </svg>
      )}
      {place === "bar" ? <span>Scoring app</span> : <><span className="scorer-try">Try our</span> <span className="scorer-what">scoring app</span></>}
    </a>
  );
}
