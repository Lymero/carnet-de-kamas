/**
 * @file The light / dark button in the header.
 *
 * The app follows the system setting until the button is used. The choice is then kept on
 * this computer (js/theme-boot.js applies it at the next start), until the theme picked is
 * the system's own: the app goes back to following the system.
 */

/** Also read by js/theme-boot.js. */
const PREFERENCE_KEY = "carnet-de-kamas.theme";

const SUN = `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 3v1.5M12 19.5V21M3 12h1.5M19.5 12H21M5.6 5.6l1.1 1.1M17.3 17.3l1.1 1.1M5.6 18.4l1.1-1.1M17.3 6.7l1.1-1.1" /></svg>`;
const MOON = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" /></svg>`;

/** @param {HTMLElement} button */
export function mountThemeButton(button) {
  const root = document.documentElement;
  const system = window.matchMedia("(prefers-color-scheme: dark)");
  const systemTheme = () => (system.matches ? "dark" : "light");
  const current = () => root.dataset.theme ?? systemTheme();

  /** Shows what a click switches to. */
  function render() {
    const dark = current() === "dark";
    button.innerHTML = dark ? SUN : MOON;
    button.title = dark ? "Passer au thème clair" : "Passer au thème sombre";
    button.setAttribute("aria-label", button.title);
  }

  button.addEventListener("click", () => {
    const next = current() === "dark" ? "light" : "dark";
    const followSystem = next === systemTheme();
    if (followSystem) delete root.dataset.theme;
    else root.dataset.theme = next;
    try {
      if (followSystem) localStorage.removeItem(PREFERENCE_KEY);
      else localStorage.setItem(PREFERENCE_KEY, next);
    } catch {
      // Not remembered on this computer; the choice still applies until the app is closed.
    }
    render();
  });
  system.addEventListener("change", render);
  render();
}
