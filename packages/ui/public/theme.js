/*
 * Runs before anything is drawn, so a dark app never flashes white.
 * A plain file (not inline) because the Windows app's security policy blocks
 * inline scripts. src/theme.ts uses the same key and the same rule.
 */
(function () {
  var pref = 'light';
  var style = 'paper';
  try {
    pref = localStorage.getItem('fieldbook.theme') || 'light';
    style = localStorage.getItem('fieldbook.style') || 'paper';
  } catch (e) {
    /* storage blocked: stay light */
  }
  var dark = style === 'navy' || pref === 'dark' || (pref === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  if (style !== 'paper') document.documentElement.setAttribute('data-style', style);
})();
