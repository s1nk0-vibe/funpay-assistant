(() => {
  "use strict";

  async function refresh() {
    const { settings = {} } = await browser.storage.local.get({ settings: {} });
    FPAThemes.applyDocumentTheme(settings.dashboardTheme || "light");
    document.dispatchEvent(new CustomEvent("fpa:themechange"));
  }

  refresh();
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.settings) {
      FPAThemes.applyDocumentTheme(
        changes.settings.newValue?.dashboardTheme || "light",
      );
    }
  });
  FPAThemes.onSystemChange(refresh);
})();
