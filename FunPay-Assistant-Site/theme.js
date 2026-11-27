(() => {
  "use strict";

  const STORAGE_KEY = "fpa_site_theme";
  const LEGACY_KEY = "fpa_site_light";
  const THEMES = ["system", "light", "dark", "ocean", "amoled"];
  const COLORS = {
    light: "#f4f6f8",
    dark: "#101215",
    ocean: "#0b1720",
    amoled: "#000000",
  };
  const media = window.matchMedia("(prefers-color-scheme: dark)");

  function readPreference() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (THEMES.includes(saved)) return saved;
      if (saved === null && localStorage.getItem(LEGACY_KEY) !== null) {
        return localStorage.getItem(LEGACY_KEY) === "1" ? "light" : "dark";
      }
    } catch (_) {
      // The system theme still works when storage is unavailable.
    }
    return "dark";
  }

  function resolve(preference) {
    if (preference !== "system")
      return THEMES.includes(preference) ? preference : "dark";
    return media.matches ? "dark" : "light";
  }

  function apply(preference, notify = false) {
    const resolved = resolve(preference);
    document.documentElement.dataset.theme = resolved;
    document.documentElement.dataset.themePreference = preference;
    document.documentElement.style.colorScheme =
      resolved === "light" ? "light" : "dark";
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", COLORS[resolved]);
    if (notify) {
      document.dispatchEvent(
        new CustomEvent("fpa:themechange", {
          detail: { preference, theme: resolved },
        }),
      );
    }
    return resolved;
  }

  let preference = readPreference();
  apply(preference);

  function set(next) {
    preference = THEMES.includes(next) ? next : "dark";
    try {
      localStorage.setItem(STORAGE_KEY, preference);
      localStorage.removeItem(LEGACY_KEY);
    } catch (_) {
      // Applying the theme for this session is enough if storage is blocked.
    }
    apply(preference, true);
  }

  const onSystemChange = () => {
    if (preference === "system") apply(preference, true);
  };
  if (media.addEventListener) media.addEventListener("change", onSystemChange);
  else media.addListener(onSystemChange);

  window.FPASiteTheme = {
    values: THEMES,
    get: () => preference,
    resolve,
    set,
  };
})();
