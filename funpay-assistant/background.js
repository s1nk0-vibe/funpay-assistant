// Chrome MV3 loads this file as a service worker; Firefox MV3 already injects
// the polyfill through background.scripts and has no importScripts in a page.
if (typeof browser === "undefined" && typeof importScripts === "function") {
  importScripts("vendor/browser-polyfill.js");
}

const DEFAULTS = {
  orders: [],
  stock: [],
  templates: [],
  bumps: [],
  events: [],
  deliveryRules: [],
  handledDelivery: [],
  handledPresenceMessages: [],
  presenceCooldowns: {},
  handledWelcome: [],
  handledCommands: [],
  settings: {
    notifications: true,
    dashboardTheme: "light",
    funpayTheme: "dark",
    darkTheme: true,
    bumpInterval: 360,
    automationEnabled: false,
    autoWelcome: false,
    commandReplies: false,
    presenceReplies: false,
    autoGuideDelivery: false,
    presenceReplyText:
      "Я — бот-автоответчик. Продавец скоро придёт, обычно в течение 15–30 минут.",
    welcomeText:
      "Здравствуйте! Спасибо за заказ #{orderId}.\nЕсли хотите проверить состояние заказа, напишите: !статус #{orderId}",
    statusPrefix: "Заказ #{orderId}: ",
    statusFallback:
      "Не удалось прочитать статус заказа на открытой странице FunPay. Откройте страницу заказа и повторите команду.",
  },
};

const randomId = () =>
  globalThis.crypto?.randomUUID?.() ||
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

function migrateSettings(settings = {}) {
  const merged = { ...DEFAULTS.settings, ...settings };
  if (!settings.funpayTheme) {
    merged.funpayTheme = settings.darkTheme === false ? "light" : "dark";
  }
  merged.darkTheme = merged.funpayTheme !== "light";
  return merged;
}

browser.runtime.onInstalled.addListener(async () => {
  const existing = await browser.storage.local.get(null);
  const merged = {
    ...DEFAULTS,
    ...existing,
    settings: migrateSettings(existing.settings),
  };
  await browser.storage.local.set(merged);
  browser.alarms.create("fpa-reminders", { periodInMinutes: 30 });
});

browser.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== "fpa-reminders") return;
  const { settings = DEFAULTS.settings, bumps = [] } =
    await browser.storage.local.get(["settings", "bumps"]);
  if (!settings.notifications) return;
  const interval = (Number(settings.bumpInterval) || 360) * 60000;
  const due = bumps.filter(
    (item) => item.enabled && Date.now() - (item.lastAt || 0) >= interval,
  );
  if (due.length) {
    browser.notifications.create({
      type: "basic",
      iconUrl: "icons/icon128.png",
      title: "FunPay Assistant",
      message: `Проверьте поднятие ${due.length} лот(а) на FunPay. Действие выполняется вручную.`,
    });
  }
});

// Events from several tabs must be appended one after another, not read-modify-written in parallel.
let eventQueue = Promise.resolve();
function recordEvent(message, sender) {
  const operation = eventQueue.then(async () => {
    const { events = [], settings = DEFAULTS.settings } =
      await browser.storage.local.get(["events", "settings"]);
    const event = {
      id: randomId(),
      at: new Date().toISOString(),
      url: sender?.tab?.url || "",
      ...message.event,
    };
    await browser.storage.local.set({
      events: [event, ...events].slice(0, 250),
    });
    if (settings.notifications && message.notify) {
      browser.notifications.create({
        type: "basic",
        iconUrl: "icons/icon128.png",
        title: "FunPay Assistant",
        message: message.notify,
      });
    }
  });
  eventQueue = operation.catch(() => {});
  return operation;
}

browser.runtime.onMessage.addListener((message, sender) => {
  if (message?.type === "FPA_EVENT") {
    return recordEvent(message, sender)
      .then(() => ({ ok: true }))
      .catch(() => ({ ok: false }));
  }
  if (message?.type === "FPA_GET_SETTINGS") {
    return browser.storage.local
      .get({ settings: DEFAULTS.settings })
      .then((data) => migrateSettings(data.settings));
  }
  return undefined;
});

browser.action.onClicked.addListener(async () => {
  const dashboardUrl = browser.runtime.getURL("dashboard.html");
  const existing = await browser.tabs.query({ url: dashboardUrl });
  if (existing.length) {
    await browser.tabs.update(existing[0].id, { active: true });
    if (existing[0].windowId != null)
      await browser.windows.update(existing[0].windowId, { focused: true });
  } else {
    await browser.tabs.create({ url: dashboardUrl });
  }
});
