/* Runs before the page is drawn, so it does not flash in the wrong colours. The choice is saved by js/i18n.js. */
window.paintLook = () => {
  let x = {};
  try {
    x = JSON.parse(localStorage.getItem('bw-look')) || {};
  } catch {}
  const page = document.documentElement;
  page.dataset.theme = x.theme === 'light' ? 'light' : 'dark';
  if (!('fixed' in page.dataset)) page.lang = x.lang === 'da' ? 'da' : 'en';
  document.querySelector('meta[name="theme-color"]').content = x.theme === 'light' ? '#f5f1f7' : '#0f0b13';
};
window.paintLook();
