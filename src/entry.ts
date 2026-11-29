// The page's one script. The rider design viewer (?riderlab) is a separate view that loads only
// when asked for; every other address is the game.
if (new URLSearchParams(location.search).has('riderlab')) {
  void import('./riderlab/lab').then((lab) => lab.startRiderLab());
} else {
  void import('./main');
}
