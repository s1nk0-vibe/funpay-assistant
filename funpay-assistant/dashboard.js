const $ = (id) => document.getElementById(id),
  moneyFormatter = new Intl.NumberFormat("ru-RU", {
    style: "currency",
    currency: "RUB",
    maximumFractionDigits: 2,
  }),
  rub = (n) => moneyFormatter.format(Number(n) || 0);
let modalSave = null;
let resizeFrame = 0;
const DEFAULT_SETTINGS = {
  darkTheme: true,
  dashboardTheme: "light",
  funpayTheme: "dark",
  notifications: true,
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
};
const get = async () => {
  const d = await browser.storage.local.get({
    orders: [],
    stock: [],
    templates: [],
    settings: DEFAULT_SETTINGS,
    bumps: [],
    events: [],
    deliveryRules: [],
    handledDelivery: [],
    handledPresenceMessages: [],
    presenceCooldowns: {},
    handledWelcome: [],
    handledCommands: [],
  });
  d.settings = migrateSettings(d.settings);
  return d;
};
function migrateSettings(settings = {}) {
  const merged = { ...DEFAULT_SETTINGS, ...settings };
  if (!settings.funpayTheme) {
    merged.funpayTheme = settings.darkTheme === false ? "light" : "dark";
  }
  merged.darkTheme = merged.funpayTheme !== "light";
  return merged;
}
function revenueOrders(orders) {
  return orders.filter(
    (order) => !/^(cancelled|refunded)$/i.test(order.status || ""),
  );
}
async function copyText(text, successMessage) {
  try {
    await navigator.clipboard.writeText(text);
    toast(successMessage);
  } catch (_) {
    toast("Браузер не разрешил доступ к буферу обмена.");
  }
}
function toast(s) {
  $("toast").textContent = s;
  $("toast").classList.add("show");
  setTimeout(() => $("toast").classList.remove("show"), 2200);
}
function empty(message) {
  return el("div", "empty", message);
}
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = String(text);
  return node;
}
function actionButton(label, key, id) {
  const button = el("button", null, label);
  button.dataset[key] = id;
  return button;
}
function row(cells) {
  const tr = el("tr");
  cells.forEach((content) => {
    const td = el("td");
    if (content instanceof Node) td.appendChild(content);
    else td.textContent = content == null ? "" : String(content);
    tr.appendChild(td);
  });
  return tr;
}
function date(s) {
  const d = new Date(s);
  return isNaN(d)
    ? "—"
    : d.toLocaleString("ru-RU", {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      });
}
function table(headers, rows) {
  if (!rows.length) return empty("Пока нет записей");
  const table = el("table", "table");
  const thead = el("thead");
  const headRow = el("tr");
  headers.forEach((header) => headRow.appendChild(el("th", null, header)));
  thead.appendChild(headRow);
  const tbody = el("tbody");
  rows.forEach((item) => tbody.appendChild(item));
  table.append(thead, tbody);
  return table;
}
async function render() {
  const d = await get(),
    counted = revenueOrders(d.orders),
    sum = counted.reduce((s, x) => s + Number(x.amount || 0), 0);
  $("totalRevenue").textContent = rub(sum);
  $("totalOrders").textContent = d.orders.length;
  $("average").textContent = rub(counted.length ? sum / counted.length : 0);
  $("stockCount").textContent = d.stock.reduce(
    (s, x) => s + Number(x.qty || 0),
    0,
  );
  const recentRows = d.orders.length
    ? d.orders.slice(0, 5).map((x) => {
        const item = el("div", "statusrow");
        item.append(
          el("span", null, x.title || x.note || `Заказ #${x.funpayId || x.id}`),
          el("b", null, x.amount ? rub(x.amount) : x.status || ""),
        );
        return item;
      })
    : [
        empty(
          "Откройте FunPay → Продажи, чтобы синхронизировать видимые заказы",
        ),
      ];
  $("recent").replaceChildren(...recentRows);
  $("ordersTable").replaceChildren(
    table(
      ["Дата", "Заказ / товар", "Статус", "Сумма"],
      d.orders.map((x) =>
        row([
          date(x.date),
          x.title || x.note || `#${x.funpayId || x.id}`,
          x.status || "—",
          x.amount ? rub(x.amount) : "—",
        ]),
      ),
    ),
  );
  $("stockTable").replaceChildren(
    table(
      ["Название", "Количество", "Действия"],
      d.stock.map((x) => {
        const actions = el("span");
        actions.append(
          actionButton("Копировать", "copy", x.id),
          document.createTextNode(" "),
          actionButton("Удалить", "delStock", x.id),
        );
        return row([x.name, x.qty, actions]);
      }),
    ),
  );
  const templates = d.templates.length
    ? d.templates.map((x) => {
        const card = el("div", "template");
        card.append(
          el("b", null, x.name),
          el("p", null, x.body),
          actionButton("Копировать текст", "copyTemplate", x.id),
          actionButton("Изменить", "editTemplate", x.id),
          actionButton("Удалить", "delTemplate", x.id),
        );
        return card;
      })
    : [empty("Создайте шаблон описания или товара")];
  $("templateList").replaceChildren(...templates);
  $("dashboardTheme").value = FPAThemes.values.includes(
    d.settings.dashboardTheme,
  )
    ? d.settings.dashboardTheme
    : "light";
  $("funpayTheme").value = FPAThemes.values.includes(d.settings.funpayTheme)
    ? d.settings.funpayTheme
    : "dark";
  $("notify").checked = !!d.settings.notifications;
  $("bumpInterval").value = String(d.settings.bumpInterval || 360);
  $("automationEnabled").checked = !!d.settings.automationEnabled;
  $("autoWelcome").checked = !!d.settings.autoWelcome;
  $("commandReplies").checked = !!d.settings.commandReplies;
  $("presenceReplies").checked = !!d.settings.presenceReplies;
  $("autoGuideDelivery").checked = !!d.settings.autoGuideDelivery;
  $("presenceReplyText").value =
    d.settings.presenceReplyText || DEFAULT_SETTINGS.presenceReplyText;
  $("welcomeText").value =
    d.settings.welcomeText || DEFAULT_SETTINGS.welcomeText;
  const bumps = d.bumps.length
    ? d.bumps.map((x) => {
        const item = el("div", "statusrow");
        const label = el("span");
        label.append(
          document.createTextNode(`${x.name} `),
          el("small", "muted", x.enabled ? "· включено" : "· выключено"),
        );
        const actions = el("span");
        actions.append(
          actionButton(x.enabled ? "Пауза" : "Включить", "toggleBump", x.id),
          document.createTextNode(" "),
          actionButton("Удалить", "delBump", x.id),
        );
        item.append(label, actions);
        return item;
      })
    : [empty("Список пока пуст")];
  $("bumpList").replaceChildren(...bumps);
  const events = d.events.length
    ? d.events.slice(0, 60).map((x) => {
        const item = el("div", "statusrow");
        const label = el("span");
        label.append(
          el("b", null, eventName(x.kind)),
          el(
            "small",
            "muted",
            ` · ${x.orderId ? `#${x.orderId}` : x.page || x.reason || ""}`,
          ),
        );
        item.append(label, el("small", "muted", date(x.at)));
        return item;
      })
    : [empty("Пока нет событий. Откройте funpay.com в этом браузере.")];
  $("eventList").replaceChildren(...events);
  drawChart(counted, Number($("period").value));
}
function eventName(k) {
  return (
    {
      page_connected: "Страница подключена",
      orders_synced: "Заказы синхронизированы",
      welcome_sent: "Отправлено приветствие",
      guide_delivered: "Гайд выдан покупателю",
      presence_reply: "Ответ о присутствии продавца",
      status_reply: "Ответ по статусу",
      send_failed: "Не удалось отправить сообщение",
      command_ignored: "Команда проигнорирована",
    }[k] ||
    k ||
    "Событие"
  );
}
function drawChart(orders, days) {
  const c = $("chart");
  if (!c) return;
  const ctx = c.getContext("2d"),
    w = Math.max(320, c.parentElement?.clientWidth || c.clientWidth || 600),
    h = 230,
    dpr = window.devicePixelRatio || 1;
  c.width = w * dpr;
  c.height = h * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const vals = Array.from({ length: days }, (_, i) => {
    let day = new Date();
    day.setHours(0, 0, 0, 0);
    day.setDate(day.getDate() - days + 1 + i);
    return orders
      .filter((o) => new Date(o.date).toDateString() === day.toDateString())
      .reduce((s, o) => s + Number(o.amount || 0), 0);
  });
  const max = Math.max(1, ...vals),
    left = 45,
    right = 12,
    top = 12,
    bottom = 28,
    cw = w - left - right,
    ch = h - top - bottom;
  const css = getComputedStyle(document.documentElement);
  const muted = css.getPropertyValue("--muted").trim() || "#92979e";
  ctx.font = "10px sans-serif";
  ctx.fillStyle = muted;
  ctx.strokeStyle = css.getPropertyValue("--chart-grid").trim() || "#edf0f2";
  for (let j = 0; j < 4; j++) {
    let y = top + (ch * j) / 3;
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(w - right, y);
    ctx.stroke();
    ctx.fillText(rub(max * (1 - j / 3)).replace(",00", ""), 2, y + 3);
  }
  ctx.beginPath();
  vals.forEach((v, i) => {
    let x = left + (days === 1 ? 0 : (i * cw) / (days - 1)),
      y = top + ch - (v / max) * ch;
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  });
  ctx.strokeStyle = css.getPropertyValue("--chart-line").trim() || "#30343a";
  ctx.lineWidth = 2;
  ctx.stroke();
  [0, Math.floor((days - 1) / 2), days - 1].forEach((i) => {
    const day = new Date();
    day.setDate(day.getDate() - days + 1 + i);
    ctx.fillStyle = muted;
    ctx.textAlign = i === 0 ? "left" : i === days - 1 ? "right" : "center";
    ctx.fillText(
      day.toLocaleDateString("ru-RU", { day: "numeric", month: "short" }),
      left + (i * cw) / (days - 1 || 1),
      h - 7,
    );
  });
  ctx.textAlign = "start";
}
function showModal(title, fields, save) {
  $("modalTitle").textContent = title;
  const nodes = [];
  fields.forEach((field) => {
    nodes.push(el("label", null, field.label));
    if (field.type === "textarea") {
      const textarea = el("textarea");
      textarea.id = `f_${field.id}`;
      textarea.value = field.value || "";
      nodes.push(textarea);
    } else {
      const input = el("input");
      input.id = `f_${field.id}`;
      input.type = field.type || "text";
      input.placeholder = field.placeholder || "";
      input.value = field.value ?? "";
      nodes.push(input);
    }
  });
  $("modalBody").replaceChildren(...nodes);
  modalSave = save;
  $("modal").classList.remove("hidden");
}
function close() {
  $("modal").classList.add("hidden");
  modalSave = null;
}
$("closeModal").onclick = $("cancel").onclick = close;
$("save").onclick = async () => {
  if (modalSave) await modalSave((id) => $("f_" + id).value);
  close();
  await render();
};
document
  .querySelectorAll(".nav")
  .forEach((b) => (b.onclick = () => go(b.dataset.tab)));
function go(tab) {
  document
    .querySelectorAll(".nav")
    .forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
  document
    .querySelectorAll(".tab")
    .forEach((x) => x.classList.toggle("show", x.id === tab));
  $("pageTitle").textContent = {
    overview: "Обзор",
    orders: "Продажи",
    stock: "Склад",
    templates: "Шаблоны лотов",
    catalog: "Каталог и автозаполнение",
    automation: "Автоматизация",
    settings: "Настройки",
  }[tab];
}
document.addEventListener("click", async (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  const action = button.dataset;
  if (action.go) {
    go(action.go);
    return;
  }
  const needsData = [
    "delStock",
    "copy",
    "copyTemplate",
    "delTemplate",
    "editTemplate",
    "toggleBump",
    "delBump",
  ].some((key) => action[key]);
  if (!needsData) return;
  const d = await get();
  if (action.delStock) {
    await browser.storage.local.set({
      stock: d.stock.filter((x) => x.id !== action.delStock),
    });
    render();
  }
  if (action.copy) {
    const item = d.stock.find((x) => x.id === action.copy);
    if (item) copyText(item.secret, "Содержимое скопировано");
  }
  if (action.copyTemplate) {
    const template = d.templates.find((x) => x.id === action.copyTemplate);
    if (template) copyText(template.body, "Шаблон скопирован");
  }
  if (action.delTemplate) {
    await browser.storage.local.set({
      templates: d.templates.filter((x) => x.id !== action.delTemplate),
    });
    render();
  }
  if (action.editTemplate) {
    const template = d.templates.find((x) => x.id === action.editTemplate);
    if (!template) return;
    showModal(
      "Изменить шаблон",
      [
        { id: "name", label: "Название", value: template.name },
        {
          id: "body",
          label: "Текст шаблона",
          type: "textarea",
          value: template.body,
        },
      ],
      async (v) => {
        template.name = v("name");
        template.body = v("body");
        await browser.storage.local.set({ templates: d.templates });
      },
    );
  }
  if (action.toggleBump) {
    await browser.storage.local.set({
      bumps: d.bumps.map((x) =>
        x.id === action.toggleBump ? { ...x, enabled: !x.enabled } : x,
      ),
    });
    render();
  }
  if (action.delBump) {
    await browser.storage.local.set({
      bumps: d.bumps.filter((x) => x.id !== action.delBump),
    });
    render();
  }
});
$("newOrder").onclick = () =>
  showModal(
    "Добавить запись продажи",
    [
      { id: "amount", label: "Сумма, ₽", type: "number" },
      { id: "note", label: "Название" },
    ],
    async (v) => {
      let amount = Number(v("amount"));
      if (!(amount > 0)) return toast("Укажите сумму больше нуля");
      const data = await get();
      data.orders.unshift({
        id: crypto.randomUUID(),
        amount,
        note: v("note"),
        date: new Date().toISOString(),
        source: "manual",
      });
      await browser.storage.local.set({ orders: data.orders });
    },
  );
$("newStock").onclick = () =>
  showModal(
    "Добавить на склад",
    [
      { id: "name", label: "Название позиции" },
      { id: "qty", label: "Количество", type: "number" },
      { id: "secret", label: "Содержимое", type: "textarea" },
    ],
    async (v) => {
      let d = await get();
      d.stock.unshift({
        id: crypto.randomUUID(),
        name: v("name"),
        qty: Math.max(1, Number(v("qty")) || 1),
        secret: v("secret"),
      });
      await browser.storage.local.set({ stock: d.stock });
    },
  );
$("newTemplate").onclick = () =>
  showModal(
    "Новый шаблон",
    [
      { id: "name", label: "Название" },
      { id: "body", label: "Текст", type: "textarea" },
    ],
    async (v) => {
      let d = await get();
      d.templates.unshift({
        id: crypto.randomUUID(),
        name: v("name"),
        body: v("body"),
      });
      await browser.storage.local.set({ templates: d.templates });
    },
  );
$("addBump").onclick = async () => {
  let name = $("bumpName").value.trim();
  if (!name) return;
  let d = await get();
  d.bumps.push({ id: crypto.randomUUID(), name, enabled: true, lastAt: 0 });
  await browser.storage.local.set({ bumps: d.bumps });
  $("bumpName").value = "";
  render();
};
async function saveSettings() {
  let d = await get();
  d.settings = {
    ...d.settings,
    dashboardTheme: $("dashboardTheme").value,
    funpayTheme: $("funpayTheme").value,
    darkTheme: $("funpayTheme").value !== "light",
    notifications: $("notify").checked,
    bumpInterval: Number($("bumpInterval").value),
    automationEnabled: $("automationEnabled").checked,
    autoWelcome: $("autoWelcome").checked,
    commandReplies: $("commandReplies").checked,
    presenceReplies: $("presenceReplies").checked,
    autoGuideDelivery: $("autoGuideDelivery").checked,
    presenceReplyText: $("presenceReplyText").value,
    welcomeText: $("welcomeText").value,
  };
  await browser.storage.local.set({ settings: d.settings });
  FPAThemes.applyDocumentTheme(d.settings.dashboardTheme);
  toast("Настройки сохранены");
}
[
  "dashboardTheme",
  "funpayTheme",
  "notify",
  "bumpInterval",
  "automationEnabled",
  "autoWelcome",
  "commandReplies",
  "presenceReplies",
  "autoGuideDelivery",
].forEach((id) => $(id).addEventListener("change", saveSettings));
$("welcomeText").addEventListener("change", saveSettings);
$("presenceReplyText").addEventListener("change", saveSettings);
$("period").onchange = render;
$("openFunPay").onclick = () =>
  browser.tabs.create({ url: "https://funpay.com/orders/trade" });
$("clearEvents").onclick = async () => {
  await browser.storage.local.set({ events: [] });
  render();
};
async function exportJSON() {
  const d = await get(),
    blob = new Blob([JSON.stringify(d, null, 2)], { type: "application/json" }),
    anchor = document.createElement("a"),
    url = URL.createObjectURL(blob);
  anchor.href = url;
  anchor.download = "funpay-assistant-backup.json";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
$("export").onclick = $("export2").onclick = exportJSON;
$("importBtn").onclick = () => $("csvFile").click();
$("csvFile").onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const lines = (await file.text()).split(/\r?\n/).filter(Boolean),
    rows = lines
      .slice(1)
      .map((line) => {
        const [amount, ...note] = line.split(",");
        return {
          id: crypto.randomUUID(),
          amount: Number(amount),
          note: note.join(",").replace(/^"|"$/g, ""),
          date: new Date().toISOString(),
          source: "csv",
        };
      })
      .filter((x) => x.amount > 0);
  const d = await get();
  await browser.storage.local.set({ orders: [...rows, ...d.orders] });
  toast(`Импортировано: ${rows.length}`);
  render();
};
$("clear").onclick = async () => {
  if (confirm("Удалить все локальные данные расширения?")) {
    await browser.storage.local.clear();
    await browser.storage.local.set({
      orders: [],
      stock: [],
      templates: [],
      settings: DEFAULT_SETTINGS,
      bumps: [],
      events: [],
      deliveryRules: [],
      handledWelcome: [],
      handledCommands: [],
    });
    render();
    toast("Данные очищены");
  }
};

// Оригинальная библиотека заготовок: только обучающие услуги Dota 2.
const LISTING_CATALOG = [
  {
    id: "dota-start",
    name: "Dota 2 — старт для новичка",
    title: "Dota 2 — текстовый гайд для новичков",
    ru: "Цифровой текстовый гайд по основам Dota 2: базовые понятия, роли, стадии матча, интерфейс и частые ошибки начинающих.\n\nОбъём: {duration}. Уровень: {level}. Дополнительно: {notes}\n\nПосле оплаты ссылка на материал будет передана через FunPay. Это информационный материал, а не индивидуальное обучение или услуга повышения рейтинга.",
    en: "Digital text guide to the basics of Dota 2 for beginners: core concepts, roles, match stages, the interface and common beginner mistakes. Scope: {duration}. Level: {level}. Additional details: {notes}. Delivered through FunPay after payment. This is an informational product, not coaching or rank boosting.",
  },
  {
    id: "dota-farm",
    name: "Dota 2 — фарм и экономика",
    title: "Dota 2 — текстовый гайд по фарму и экономике",
    ru: "Текстовый материал по экономике Dota 2: добивание крипов, распределение ресурсов, безопасные маршруты фарма, тайминги и приоритеты по ходу матча.\n\nОбъём: {duration}. Уровень: {level}. Дополнительно: {notes}\n\nЦифровой информационный материал. Ссылка предоставляется после оплаты через FunPay.",
    en: "A text guide to Dota 2 economy: last hitting, resource allocation, safer farming routes, timings and priorities throughout a match. Scope: {duration}. Level: {level}. Additional details: {notes}. Digital informational product delivered through FunPay after payment.",
  },
  {
    id: "dota-map",
    name: "Dota 2 — карта и обзор",
    title: "Dota 2 — текстовый гайд по карте и вижену",
    ru: "Текстовый гайд по карте Dota 2: обзор, варды, контроль ключевых зон, чтение перемещений соперника и базовые решения по объектам.\n\nОбъём: {duration}. Уровень: {level}. Дополнительно: {notes}\n\nМатериал для самостоятельного изучения. Ссылка выдаётся после оплаты через FunPay.",
    en: "A Dota 2 text guide covering map awareness, wards, key areas, reading enemy movements and basic objective decisions. Scope: {duration}. Level: {level}. Additional details: {notes}. Self-study material delivered through FunPay after payment.",
  },
  {
    id: "dota-items",
    name: "Dota 2 — предметы и сборки",
    title: "Dota 2 — текстовый гайд по предметам и сборкам",
    ru: "Текстовый гайд о выборе предметов в Dota 2: составы команд, темп матча, угрозы и задачи своей роли.\n\nОбъём: {duration}. Уровень: {level}. Дополнительно: {notes}\n\nГайд не обещает универсальную сборку или гарантированный игровой результат. Ссылка предоставляется после оплаты через FunPay.",
    en: "A text guide to item decisions in Dota 2, considering team lineups, match tempo, threats and role responsibilities. Scope: {duration}. Level: {level}. Additional details: {notes}. No universal build or gameplay result is guaranteed. Delivered through FunPay after payment.",
  },
  {
    id: "roblox-start",
    name: "Roblox — старт без ошибок",
    title: "Roblox — текстовый гайд для новичков",
    ru: "Цифровой текстовый гайд по основам Roblox: настройки, интерфейс, безопасность аккаунта, поиск режимов и советы для комфортного старта.\n\nОбъём: {duration}. Уровень: {level}. Дополнительно: {notes}\n\nТолько информационный материал. Ссылка выдаётся после оплаты через FunPay.",
    en: "Digital text guide to Roblox basics: settings, interface, account safety, discovering experiences and getting started. Scope: {duration}. Level: {level}. Additional details: {notes}. Informational product delivered through FunPay after payment.",
  },
  {
    id: "roblox-economy",
    name: "Roblox — прогресс и экономика",
    title: "Roblox — текстовый гайд по прогрессу и экономике",
    ru: "Текстовый материал с общими принципами планирования прогресса, управления игровыми ресурсами и выбора целей в Roblox. Конкретные режимы и версии указываются в самом материале.\n\nОбъём: {duration}. Уровень: {level}. Дополнительно: {notes}\n\nСсылка на цифровой материал предоставляется после оплаты через FunPay.",
    en: "A text guide with general principles for planning progression, managing in-game resources and setting goals in Roblox. Specific experiences and versions are identified in the material. Scope: {duration}. Level: {level}. Additional details: {notes}. Delivered through FunPay after payment.",
  },
  {
    id: "minecraft-start",
    name: "Minecraft — руководство для новичка",
    title: "Minecraft — текстовый гайд для начинающих",
    ru: "Текстовый гайд по началу игры в Minecraft: первые ресурсы, базовые инструменты, укрытие, исследование мира и основы выживания.\n\nОбъём: {duration}. Уровень: {level}. Дополнительно: {notes}\n\nЦифровой материал для самостоятельного чтения. Ссылка предоставляется после оплаты через FunPay.",
    en: "A Minecraft beginner text guide covering first resources, basic tools, shelter, world exploration and survival fundamentals. Scope: {duration}. Level: {level}. Additional details: {notes}. Digital self-study material delivered through FunPay after payment.",
  },
  {
    id: "minecraft-redstone",
    name: "Minecraft — основы редстоуна",
    title: "Minecraft — текстовый гайд по основам редстоуна",
    ru: "Текстовый материал по базовым принципам редстоуна в Minecraft: сигналы, повторители, компараторы и простые схемы. Совместимость с версией игры указывается в гайде.\n\nОбъём: {duration}. Уровень: {level}. Дополнительно: {notes}\n\nСсылка предоставляется после оплаты через FunPay.",
    en: "A text guide to Minecraft redstone fundamentals: signals, repeaters, comparators and simple circuits. Game-version compatibility is specified in the guide. Scope: {duration}. Level: {level}. Additional details: {notes}. Delivered through FunPay after payment.",
  },
  {
    id: "cs2-basics",
    name: "Counter-Strike 2 — основы",
    title: "CS2 — текстовый гайд для начинающих",
    ru: "Текстовый гайд по основам Counter-Strike 2: режимы, экономика раундов, роли, командное взаимодействие и базовые принципы принятия решений.\n\nОбъём: {duration}. Уровень: {level}. Дополнительно: {notes}\n\nИнформационный материал без обещаний ранга или побед. Ссылка предоставляется после оплаты через FunPay.",
    en: "A Counter-Strike 2 beginner text guide covering modes, round economy, roles, teamwork and basic decision-making. Scope: {duration}. Level: {level}. Additional details: {notes}. No rank or win outcome is promised. Delivered through FunPay after payment.",
  },
  {
    id: "valorant-basics",
    name: "Valorant — основы и роли",
    title: "Valorant — текстовый гайд по основам и ролям",
    ru: "Текстовый гайд по базовым механикам Valorant: роли агентов, экономика раундов, использование способностей, командные задачи и основы карты.\n\nОбъём: {duration}. Уровень: {level}. Дополнительно: {notes}\n\nЦифровой информационный продукт. Ссылка выдаётся после оплаты через FunPay.",
    en: "A Valorant text guide covering agent roles, round economy, ability usage, team responsibilities and map fundamentals. Scope: {duration}. Level: {level}. Additional details: {notes}. Digital informational product delivered through FunPay after payment.",
  },
];
let currentDraft = null;
function fillCatalogSelect() {
  const sel = $("catalogTemplate");
  if (!sel) return;
  const category = $("catalogCategory").value;
  const previous = sel.value;
  const items = LISTING_CATALOG.filter(
    (item) => category === "all" || item.id.startsWith(`${category}-`),
  );
  sel.replaceChildren(
    ...items.map((item) => {
      const option = el("option", null, item.name);
      option.value = item.id;
      return option;
    }),
  );
  if (items.some((item) => item.id === previous)) sel.value = previous;
}
function buildDraft() {
  const item =
    LISTING_CATALOG.find((x) => x.id === $("catalogTemplate").value) ||
    LISTING_CATALOG[0];
  const vars = {
    duration: $("draftDuration").value.trim() || "60 минут",
    level: $("draftLevel").value,
    notes: $("draftNotes").value.trim() || "Не указано",
  };
  const apply = (t) =>
    t.replace(/\{(duration|level|notes)\}/g, (_, k) => vars[k]);
  const price = Math.max(1, Number($("draftPrice").value) || 1);
  const guideUrl = ($("draftTelegraphUrl")?.value || "").trim();
  const guideLine =
    "\n\nПосле оплаты покупатель получит ссылку на цифровой текстовый материал через FunPay.";
  currentDraft = {
    title: item.title,
    description: apply(item.ru) + guideLine,
    english: apply(item.en),
    price,
    category: "Цифровые товары / Гайды",
    deliveryText: guideUrl,
  };
  $("draftTitle").value = currentDraft.title;
  $("draftDescription").value = currentDraft.description;
  $("draftEnglish").value = currentDraft.english;
  $("draftNotice").textContent =
    `Черновик готов · ${price} ₽ · рекомендуемая категория: цифровые материалы / гайды. Проверьте подходящую категорию на FunPay.`;
}
fillCatalogSelect();
if ($("saveDeliveryRule"))
  $("saveDeliveryRule").onclick = async () => {
    if (!currentDraft) buildDraft();
    const url = ($("draftTelegraphUrl").value || "").trim();
    if (!/^https:\/\/telegra\.ph\//i.test(url)) {
      toast("Укажите действительную ссылку на ваш Telegraph-материал");
      return;
    }
    const d = await get();
    d.deliveryRules = d.deliveryRules || [];
    d.deliveryRules = d.deliveryRules.filter(
      (x) =>
        x.matchTitle !== ($("draftTitle").value.trim() || currentDraft.title),
    );
    d.deliveryRules.push({
      id: crypto.randomUUID(),
      matchTitle: $("draftTitle").value.trim() || currentDraft.title,
      link: url,
      enabled: true,
    });
    await browser.storage.local.set({ deliveryRules: d.deliveryRules });
    toast("Ссылка сохранена для автовыдачи по точному названию заказа");
  };
if ($("generateDraft")) {
  $("generateDraft").onclick = buildDraft;
  $("catalogTemplate").onchange = buildDraft;
  $("catalogCategory").onchange = () => {
    fillCatalogSelect();
    buildDraft();
  };
  $("fillFunpay").onclick = async () => {
    if (!currentDraft) buildDraft();
    const tabs = await browser.tabs.query({ url: "https://funpay.com/*" });
    const tab = tabs.find((x) => x.active) || tabs[0];
    if (!tab?.url?.startsWith("https://funpay.com/")) {
      toast(
        "Откройте FunPay в другой вкладке и перейдите к форме создания лота",
      );
      return;
    }
    try {
      const result = await browser.tabs.sendMessage(tab.id, {
        type: "FPA_FILL_LISTING",
        draft: {
          ...currentDraft,
          title: $("draftTitle").value,
          description: $("draftDescription").value,
          english: $("draftEnglish").value,
          price: Number($("draftPrice").value),
        },
      });
      toast(
        result?.ok
          ? `Заполнено полей: ${result.filled}. Проверьте форму.`
          : result?.error || "Поля формы не найдены",
      );
    } catch (_) {
      toast("Не удалось связаться со страницей FunPay. Обновите вкладку.");
    }
  };
  buildDraft();
}

let renderTimer = 0;
browser.storage.onChanged.addListener((changes, area) => {
  const keys = [
    "orders",
    "stock",
    "templates",
    "bumps",
    "events",
    "deliveryRules",
  ];
  if (area !== "local" || !$("modal").classList.contains("hidden")) return;
  if (!keys.some((key) => changes[key])) return;
  clearTimeout(renderTimer);
  renderTimer = setTimeout(render, 150);
});
window.addEventListener(
  "resize",
  () => {
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(() => {
      get().then((d) =>
        drawChart(revenueOrders(d.orders), Number($("period").value)),
      );
    });
  },
  { passive: true },
);
document.addEventListener("fpa:themechange", () => {
  get().then((d) =>
    drawChart(revenueOrders(d.orders), Number($("period").value)),
  );
});
const browserName = /Firefox/i.test(navigator.userAgent)
  ? "Firefox"
  : "Chromium";
$("browserLabel").textContent =
  `v${browser.runtime.getManifest().version} · ${browserName}`;
render();
