/** The league's own darts scorer, a separate app at its own address (the `dart-scorer` repo). */
export const SCORER_URL = "https://scorer.raleighdarts.com";

/** The way to the scorer in every inner page's site bar: a small target over "Scoring app". */
export function ScorerLink() {
  return (
    <a className="scorer-link" href={SCORER_URL} aria-label="Scoring app" title="Scoring app">
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
        <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2.4" />
        <circle cx="12" cy="12" r="4.5" fill="none" stroke="currentColor" strokeWidth="2.4" />
        <circle cx="12" cy="12" r="1.4" fill="currentColor" />
      </svg>
      <span>Scoring app</span>
    </a>
  );
}

/**
 * The lander's second choice, "Score a game" (owner, 2026-12-22): a dartboard-green card with a
 * real picture of the scorer mid-game, all of it one link. Phones show the scorer upright, wide
 * screens on its side. Opens in the same tab: the scorer is a full-screen app and Back comes home.
 * The pictures are its `?demo` match; retake them if the scorer's look changes.
 */
export function ScorerCard() {
  const base = import.meta.env.BASE_URL;
  return (
    <a className="scorer-card" href={SCORER_URL}>
      <span className="scorer-words">
        <b>Score a game</b>
        <span>301, 501 and cricket, at the board</span>
        <span className="scorer-start">Start scoring</span>
      </span>
      <picture className="scorer-shot">
        <source media="(min-width: 960px)" srcSet={`${base}scorer-land.webp`} width={1200} height={690} />
        <img src={`${base}scorer-phone.webp`} alt="" width={600} height={1200} />
      </picture>
    </a>
  );
}
