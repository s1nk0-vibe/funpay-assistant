(() => {
  "use strict";

  const THEMES = ["system", "light", "dark", "ocean", "amoled"];
  const DASHBOARD_META_COLORS = {
    light: "#f5f6f7",
    dark: "#111315",
    ocean: "#0b1720",
    amoled: "#000000",
  };
  const FUNPAY_VARS = {
    dark: {
      bg: "#111315",
      surface: "#191c20",
      raised: "#202429",
      field: "#101215",
      text: "#e7e9ec",
      soft: "#d9dde2",
      link: "#a9c8ff",
      line: "#30353b",
      muted: "#858d97",
      primary: "#315f9d",
      stripe: "#20252a",
      meta: "#111315",
    },
    ocean: {
      bg: "#0b1720",
      surface: "#122735",
      raised: "#173243",
      field: "#0a1b26",
      text: "#e8f5f7",
      soft: "#c3d9df",
      link: "#72d6d0",
      line: "#31586b",
      muted: "#8caab5",
      primary: "#197d83",
      stripe: "#173243",
      meta: "#0b1720",
    },
    amoled: {
      bg: "#000000",
      surface: "#070707",
      raised: "#121212",
      field: "#000000",
      text: "#f5f5f5",
      soft: "#e3e3e3",
      link: "#b5c8ff",
      line: "#333333",
      muted: "#999999",
      primary: "#3b5891",
      stripe: "#0d0d0d",
      meta: "#000000",
    },
  };

  const media = window.matchMedia("(prefers-color-scheme: dark)");

  function resolve(preference) {
    if (preference === "system") return media.matches ? "dark" : "light";
    return THEMES.includes(preference) ? preference : "dark";
  }

  function applyDocumentTheme(preference) {
    const theme = resolve(preference);
    const root = document.documentElement;
    root.dataset.fpaTheme = theme;
    root.dataset.fpaThemePreference = THEMES.includes(preference)
      ? preference
      : "dark";
    root.style.colorScheme = theme === "light" ? "light" : "dark";
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", DASHBOARD_META_COLORS[theme]);
    return theme;
  }

  const FUNPAY_CSS = `
    html[data-fpa-theme] { color-scheme: dark !important; }
    html[data-fpa-theme], html[data-fpa-theme] body,
    html[data-fpa-theme] .wrapper, html[data-fpa-theme] .container,
    html[data-fpa-theme] .container-fluid, html[data-fpa-theme] .content,
    html[data-fpa-theme] .page-content, html[data-fpa-theme] .main-content {
      background-color: var(--fpa-bg) !important;
      color: var(--fpa-text) !important;
    }
    html[data-fpa-theme] .navbar, html[data-fpa-theme] .navbar-default,
    html[data-fpa-theme] .header, html[data-fpa-theme] .footer,
    html[data-fpa-theme] .modal-content, html[data-fpa-theme] .dropdown-menu,
    html[data-fpa-theme] .popover, html[data-fpa-theme] .panel,
    html[data-fpa-theme] .panel-default, html[data-fpa-theme] .well,
    html[data-fpa-theme] .list-group-item, html[data-fpa-theme] .media,
    html[data-fpa-theme] .tc-item, html[data-fpa-theme] .chat-container,
    html[data-fpa-theme] .chat-box, html[data-fpa-theme] .chat-form,
    html[data-fpa-theme] .chat-msg-item, html[data-fpa-theme] .form-control,
    html[data-fpa-theme] .input-group-addon, html[data-fpa-theme] .table,
    html[data-fpa-theme] .table > tbody > tr > td,
    html[data-fpa-theme] .table > thead > tr > th,
    html[data-fpa-theme] .alert, html[data-fpa-theme] .nav-tabs > li > a {
      background-color: var(--fpa-surface) !important;
      color: var(--fpa-soft) !important;
      border-color: var(--fpa-line) !important;
    }
    html[data-fpa-theme] .panel-heading, html[data-fpa-theme] .panel-footer,
    html[data-fpa-theme] .modal-header, html[data-fpa-theme] .modal-footer,
    html[data-fpa-theme] .chat-header { background: var(--fpa-raised) !important; border-color: var(--fpa-line) !important; }
    html[data-fpa-theme] a, html[data-fpa-theme] .link, html[data-fpa-theme] .text-primary { color: var(--fpa-link) !important; }
    html[data-fpa-theme] a:hover { filter: brightness(1.15); }
    html[data-fpa-theme] h1, html[data-fpa-theme] h2, html[data-fpa-theme] h3,
    html[data-fpa-theme] h4, html[data-fpa-theme] p, html[data-fpa-theme] label,
    html[data-fpa-theme] span, html[data-fpa-theme] small, html[data-fpa-theme] td,
    html[data-fpa-theme] th, html[data-fpa-theme] li, html[data-fpa-theme] .text-muted { color: var(--fpa-soft) !important; }
    html[data-fpa-theme] input, html[data-fpa-theme] textarea,
    html[data-fpa-theme] select, html[data-fpa-theme] .form-control {
      background: var(--fpa-field) !important;
      color: var(--fpa-text) !important;
      border-color: var(--fpa-line) !important;
      box-shadow: none !important;
    }
    html[data-fpa-theme] input::placeholder, html[data-fpa-theme] textarea::placeholder { color: var(--fpa-muted) !important; }
    html[data-fpa-theme] .btn, html[data-fpa-theme] button, html[data-fpa-theme] .btn-default,
    html[data-fpa-theme] .btn-link {
      background-color: var(--fpa-raised) !important;
      color: var(--fpa-text) !important;
      border-color: var(--fpa-line) !important;
    }
    html[data-fpa-theme] .btn-primary { background: var(--fpa-primary) !important; border-color: var(--fpa-primary) !important; color: #fff !important; }
    html[data-fpa-theme] .table-striped > tbody > tr:nth-of-type(odd),
    html[data-fpa-theme] .table-hover > tbody > tr:hover { background: var(--fpa-stripe) !important; }
    html[data-fpa-theme] .nav > li > a, html[data-fpa-theme] .nav-tabs > li > a { color: var(--fpa-soft) !important; }
    html[data-fpa-theme] .nav-tabs > li.active > a, html[data-fpa-theme] .nav-tabs > li.active > a:hover {
      background: var(--fpa-raised) !important; color: var(--fpa-text) !important; border-color: var(--fpa-line) !important;
    }
    html[data-fpa-theme] hr, html[data-fpa-theme] .divider { border-color: var(--fpa-line) !important; }
    html[data-fpa-theme] .chat-msg-item, html[data-fpa-theme] .chat-msg-body,
    html[data-fpa-theme] .chat-msg-text { color: var(--fpa-soft) !important; }
  `;

  function applyFunPayTheme(preference) {
    const theme = resolve(preference);
    const root = document.documentElement;
    let style = document.getElementById("fpa-funpay-theme");
    if (theme === "light") {
      root.removeAttribute("data-fpa-theme");
      root.style.removeProperty("color-scheme");
      style?.remove();
      return theme;
    }
    const palette = FUNPAY_VARS[theme] || FUNPAY_VARS.dark;
    const variables = Object.entries(palette)
      .map(([name, value]) => `--fpa-${name}: ${value};`)
      .join("");
    root.setAttribute("data-fpa-theme", theme);
    root.style.colorScheme = "dark";
    if (!style) {
      style = document.createElement("style");
      style.id = "fpa-funpay-theme";
      (document.head || root).appendChild(style);
    }
    style.textContent = `html[data-fpa-theme]{${variables}}${FUNPAY_CSS}`;
    return theme;
  }

  function onSystemChange(callback) {
    if (media.addEventListener) media.addEventListener("change", callback);
    else media.addListener(callback);
  }

  globalThis.FPAThemes = {
    values: THEMES,
    resolve,
    applyDocumentTheme,
    applyFunPayTheme,
    onSystemChange,
  };
})();
