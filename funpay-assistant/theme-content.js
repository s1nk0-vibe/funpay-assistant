(() => {
  "use strict";

  function preference(settings) {
    if (settings?.funpayTheme) return settings.funpayTheme;
    return settings?.darkTheme === false ? "light" : "dark";
  }

  async function refresh() {
    const { settings = {} } = await browser.storage.local.get({ settings: {} });
    FPAThemes.applyFunPayTheme(preference(settings));
  }

  refresh();
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.settings) {
      FPAThemes.applyFunPayTheme(preference(changes.settings.newValue));
    }
  });
  FPAThemes.onSystemChange(refresh);
})();
