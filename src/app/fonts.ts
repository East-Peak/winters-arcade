/** Also preloaded from index.html (same URL, so the browser reuses that fetch): keep the two in step. */
export const FONT_CSS =
  'https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@500;600;700&family=Bungee&display=swap';
export const BANNER_FONT = "'Bungee', Impact, 'Arial Black', sans-serif";
/** How long to wait for the banner typeface before drawing the course with the fallback. */
const FONT_WAIT_MS = 600;

/**
 * The display faces are a nicety: index.html starts the stylesheet with the page (and asks for the
 * banner face the moment it arrives), so this usually finds both already there; fallbacks in the CSS
 * cover the rest. Resolves once the stylesheet has arrived (or failed).
 */
function loadStylesheet(): Promise<void> {
  return new Promise((resolve) => {
    const link =
      [...document.head.querySelectorAll('link')].find(
        (l) => l.getAttribute('href') === FONT_CSS,
      ) ?? Object.assign(document.createElement('link'), { rel: 'stylesheet', href: FONT_CSS });
    // The page's own link has already finished (its sheet is there) or failed (index.html marks it).
    if (link.sheet || link.dataset.failed) return resolve();
    link.addEventListener('load', () => resolve());
    link.addEventListener('error', () => resolve());
    if (!link.isConnected) document.head.append(link);
  });
}

/** Give the banner typeface a moment; draw with the fallback rather than hold the first frame. */
export async function waitForBannerFont(): Promise<void> {
  const banner = loadStylesheet().then(() => document.fonts?.load(`32px ${BANNER_FONT}`));
  await Promise.race([
    banner.catch(() => undefined),
    new Promise((resolve) => setTimeout(resolve, FONT_WAIT_MS)),
  ]);
}
