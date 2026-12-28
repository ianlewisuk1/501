import { openInBrowser } from "./install";

/** The league's own darts scorer, a separate app at its own address (the `dart-scorer` repo). */
export const SCORER_URL = "https://scorer.raleighdarts.com";

/** The way to the scorer in every inner page's site bar: a small target over "Scoring app". */
export function ScorerLink() {
  return (
    <a className="scorer-link" href={SCORER_URL} target="_blank" rel="noopener" onClick={(e) => openInBrowser(e, SCORER_URL)} aria-label="Scoring app" title="Scoring app">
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
 * The scorer's advert on the lander, "Try the new scoring app" (owner, 2026-12-23): a dartboard-green card
 * with a real picture of the scorer mid-game, all of it one link. Under the dartboard on phones and
 * tablets; `desk` is the wide screens' copy, at the top of the middle column. Narrow screens show
 * the scorer upright, the rest on its side. Always a new browser tab (owner, 2026-12-24): from RDL's
 * home-screen app too, it opens in the browser itself, not a window inside RDL (`openInBrowser`). The pictures are its `?demo` match; retake them if the scorer's look changes.
 */
export function ScorerCard({ desk = false }: { desk?: boolean }) {
  const base = import.meta.env.BASE_URL;
  return (
    <a className={desk ? "scorer-card desk" : "scorer-card"} href={SCORER_URL} target="_blank" rel="noopener" onClick={(e) => openInBrowser(e, SCORER_URL)}>
      <span className="scorer-words">
        <b>Try the new scoring app!</b>
        <ul className="scorer-sub">
          <li>Play the bot</li>
          <li>Score your games in 501, cricket or 301 DIDO</li>
        </ul>
        <span className="scorer-start">Start scoring</span>
      </span>
      <picture className="scorer-shot">
        <source media="(min-width: 600px) and (max-width: 959px) and (min-height: 700px), (min-width: 1180px)" srcSet={`${base}scorer-land.webp`} width={1200} height={690} />
        {/* The wide copy is hidden on phones, and lazy, so it never loads there. */}
        <img src={`${base}scorer-phone.webp`} alt="" width={600} height={1200} loading={desk ? "lazy" : undefined} />
      </picture>
    </a>
  );
}
