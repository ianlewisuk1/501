/** The league's own darts scorer, a separate app at its own address (the `dart-scorer` repo). */
export const SCORER_URL = "https://scorer.raleighdarts.com";

/**
 * "Launch the RDL scorer": in the lander's top left corner on phones (opposite the Light/Dark
 * switch), in the wide lander's menu bar, and as a short "Scorer" in every other page's site bar.
 * Opens in the same tab: the scorer is a full-screen app and Back comes home.
 */
export function ScorerLink({ place }: { place: "lander" | "desk" | "bar" }) {
  const short = place !== "desk";
  return (
    <a className={`scorer-link ${place}`} href={SCORER_URL} aria-label="Launch the RDL scorer" title="Launch the RDL scorer">
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
        <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2" />
        <circle cx="12" cy="12" r="4.5" fill="none" stroke="currentColor" strokeWidth="2" />
        <circle cx="12" cy="12" r="1.4" fill="currentColor" />
      </svg>
      {short ? <span>Scorer</span> : <span><span className="scorer-long">Launch the s</span><span className="scorer-short">S</span>corer</span>}
    </a>
  );
}
