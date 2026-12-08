/**
 * The podium's artwork (one atlas, `public/brand/podium-atlas.webp`) is fetched on demand and
 * kept: never in the first frame or on the way to the race, only when the game asks for it
 * (shortly after a race begins, and again when the podium is built, which finds it done).
 */
export interface ArtLoader {
  /** Starts the fetch if it has not started; resolves to the image, or null when it could not be had. */
  load(): Promise<CanvasImageSource | null>;
  /** The image if it has already arrived. */
  ready(): CanvasImageSource | null;
}

export function createArtLoader(fetchIt: () => Promise<CanvasImageSource>): ArtLoader {
  let image: CanvasImageSource | null = null;
  let pending: Promise<CanvasImageSource | null> | null = null;
  return {
    load() {
      pending ??= fetchIt().then(
        (got) => (image = got),
        () => {
          // Try again next time; the wall stands lettered until then.
          pending = null;
          return null;
        },
      );
      return pending;
    },
    ready: () => image,
  };
}

/** The game's loader: the atlas file beside the page, decoded off the main thread's critical path. */
export const podiumArt: ArtLoader = createArtLoader(async () => {
  const url = `${import.meta.env.BASE_URL}brand/podium-atlas.webp`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`podium atlas ${response.status}`);
  return createImageBitmap(await response.blob());
});
