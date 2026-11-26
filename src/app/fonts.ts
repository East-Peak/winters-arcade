const FONT_CSS =
  'https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@500;600;700&family=Bungee&display=swap';
export const BANNER_FONT = "'Bungee', Impact, 'Arial Black', sans-serif";
/** How long to wait for the banner typeface before drawing the course with the fallback. */
const FONT_WAIT_MS = 1200;

/**
 * The display faces are a nicety: fetched without blocking first paint, with fallbacks
 * in the CSS. Resolves once the stylesheet has arrived (or failed).
 */
function loadStylesheet(): Promise<void> {
  return new Promise((resolve) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = FONT_CSS;
    link.addEventListener('load', () => resolve());
    link.addEventListener('error', () => resolve());
    document.head.append(link);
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
