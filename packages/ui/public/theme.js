/*
 * Runs before anything is drawn, so a dark app never flashes white.
 * A plain file (not inline) because the Windows app's security policy blocks
 * inline scripts. src/theme.ts uses the same key and the same rule.
 */
(function () {
  var pref = 'light';
  try {
    pref = localStorage.getItem('fieldbook.theme') || 'light';
  } catch (e) {
    /* storage blocked: stay light */
  }
  var dark = pref === 'dark' || (pref === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
})();
