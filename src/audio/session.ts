/**
 * Tell iOS this page plays its sound like a game or a video: heard with the ringer switch on
 * silent. The player turns the game's sound off in the pause menu, not with the side switch,
 * which is where a rider on a phone otherwise hears nothing and takes the game for silent.
 * Safari only; other browsers have no audio session and nothing happens.
 */
export function claimPlayback(nav: object): void {
  try {
    const session = (nav as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = 'playback';
  } catch {
    /* not supported, or refused: the sound follows the browser's own rule */
  }
}
