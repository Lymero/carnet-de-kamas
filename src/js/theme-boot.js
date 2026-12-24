/**
 * @file Applies the theme chosen with the header's button before the page is first drawn.
 *
 * A classic script loaded in <head>, since modules only run once the page is parsed: the
 * other theme would flash first. It is a file because the desktop app's content security
 * policy refuses inline scripts. ui/theme.js writes the preference and handles the button.
 */
(() => {
  try {
    const theme = localStorage.getItem("carnet-de-kamas.theme");
    if (theme === "light" || theme === "dark") document.documentElement.dataset.theme = theme;
  } catch {
    // Storage unavailable: the page follows the system setting.
  }
})();
