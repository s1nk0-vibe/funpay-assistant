(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const STORAGE_KEY = "fpa_site_data";
  const DEFAULT_REPLY =
    "Я — бот-автоответчик. Продавец скоро придёт, обычно в течение 15–30 минут.";
  const moneyFormatter = new Intl.NumberFormat("ru-RU", {
    style: "currency",
    currency: "RUB",
    maximumFractionDigits: 0,
  });
  const dateFormatter = new Intl.DateTimeFormat("ru-RU", {
    dateStyle: "short",
    timeStyle: "short",
  });
  const rub = (value) => moneyFormatter.format(Number(value) || 0);
  const esc = (value) =>
    String(value ?? "").replace(
      /[&<>"']/g,
      (char) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[char],
    );
  const emptyData = () => ({ orders: [], stock: [], settings: {} });
  const randomId = () =>
    globalThis.crypto?.randomUUID?.() ||
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

  let saveAction = null;
  let toastTimer = null;
  let resizeFrame = 0;

  function read() {
    try {
      const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      return {
        orders: Array.isArray(value?.orders) ? value.orders : [],
        stock: Array.isArray(value?.stock) ? value.stock : [],
        settings:
          value?.settings && typeof value.settings === "object"
            ? value.settings
            : {},
      };
    } catch (_) {
      return emptyData();
    }
  }

  function write(data) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      return true;
    } catch (_) {
      toast(
        "Не удалось сохранить данные. Проверьте доступ к хранилищу браузера.",
      );
      return false;
    }
  }

  function toast(message) {
    clearTimeout(toastTimer);
    $("toast").textContent = message;
    $("toast").classList.add("show");
    toastTimer = setTimeout(() => $("toast").classList.remove("show"), 2300);
  }

  function modal(title, fields, action) {
    $("modalTitle").textContent = title;
    $("modalFields").innerHTML = fields
      .map(
        (field) => `
      <div class="field spaced">
        <label for="mf_${esc(field.id)}">${esc(field.label)}</label>
        ${
          field.type === "textarea"
            ? `<textarea id="mf_${esc(field.id)}" placeholder="${esc(field.placeholder || "")}">${esc(field.value || "")}</textarea>`
            : `<input id="mf_${esc(field.id)}" type="${esc(field.type || "text")}" value="${esc(field.value || "")}" placeholder="${esc(field.placeholder || "")}"${field.type === "number" ? ' min="0" step="0.01"' : ""}>`
        }
      </div>`,
      )
      .join("");
    saveAction = action;
    $("modal").classList.add("open");
    $("modalFields").querySelector("input, textarea")?.focus();
  }

  function closeModal() {
    $("modal").classList.remove("open");
    saveAction = null;
  }

  $("cancelModal").addEventListener("click", closeModal);
  $("modal").addEventListener("click", (event) => {
    if (event.target === $("modal")) closeModal();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && $("modal").classList.contains("open"))
      closeModal();
  });
  $("confirmModal").addEventListener("click", () => {
    if (saveAction?.((id) => $(`mf_${id}`).value) === false) return;
    closeModal();
    render();
  });

  function nav(page) {
    document.querySelectorAll(".page").forEach((element) => {
      element.classList.toggle("active", element.id === page);
    });
    document.querySelectorAll("[data-page]").forEach((button) => {
      button.classList.toggle("active", button.dataset.page === page);
    });
    $("pageTitle").textContent =
      {
        overview: "Обзор",
        orders: "Продажи",
        stock: "Склад",
        automation: "Автоматизация",
        settings: "Настройки",
      }[page] || "Обзор";
  }

  document.querySelectorAll("[data-page]").forEach((button) => {
    button.addEventListener("click", () => nav(button.dataset.page));
  });
  document.querySelectorAll("[data-jump]").forEach((button) => {
    button.addEventListener("click", () => nav(button.dataset.jump));
  });

  function dailyRevenue(orders) {
    const values = Array(7).fill(0);
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - 6);
    for (const order of orders) {
      const date = new Date(order.date);
      if (Number.isNaN(date.getTime())) continue;
      const index = Math.floor((date - start) / 86400000);
      if (index >= 0 && index < 7) values[index] += Number(order.amount) || 0;
    }
    return values;
  }

  function drawChart(orders) {
    const canvas = $("chart");
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dpr = window.devicePixelRatio || 1;
    const width = Math.max(300, rect.width);
    const height = rect.height;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const context = canvas.getContext("2d");
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, width, height);

    const values = dailyRevenue(orders);
    const max = Math.max(1, ...values);
    const left = 48;
    const right = 12;
    const top = 15;
    const bottom = 29;
    const chartWidth = width - left - right;
    const chartHeight = height - top - bottom;
    const css = getComputedStyle(document.documentElement);
    const line = css.getPropertyValue("--line").trim();
    const muted = css.getPropertyValue("--muted").trim();
    const accent = css.getPropertyValue("--blue").trim();

    context.font = "10px system-ui";
    context.fillStyle = muted;
    context.strokeStyle = line;
    context.lineWidth = 1;
    for (let index = 0; index < 4; index++) {
      const y = top + (chartHeight * index) / 3;
      context.beginPath();
      context.moveTo(left, y);
      context.lineTo(width - right, y);
      context.stroke();
      context.fillText(rub(max * (1 - index / 3)), 2, y + 3);
    }

    const point = (value, index) => ({
      x: left + (index * chartWidth) / 6,
      y: top + chartHeight - (value / max) * chartHeight,
    });
    context.beginPath();
    values.forEach((value, index) => {
      const { x, y } = point(value, index);
      if (index) context.lineTo(x, y);
      else context.moveTo(x, y);
    });
    context.strokeStyle = accent;
    context.lineWidth = 2.5;
    context.stroke();

    values.forEach((value, index) => {
      const { x, y } = point(value, index);
      context.beginPath();
      context.arc(x, y, 3, 0, Math.PI * 2);
      context.fillStyle = accent;
      context.fill();
      const date = new Date();
      date.setDate(date.getDate() - 6 + index);
      context.fillStyle = muted;
      context.textAlign = index === 0 ? "left" : index === 6 ? "right" : "center";
      context.fillText(
        date.toLocaleDateString("ru-RU", { day: "numeric", month: "short" }),
        x,
        height - 7,
      );
      context.textAlign = "start";
    });
  }

  function render() {
    const data = read();
    const sum = data.orders.reduce(
      (total, order) => total + (Number(order.amount) || 0),
      0,
    );
    $("revenue").textContent = rub(sum);
    $("orderCount").textContent = data.orders.length;
    $("average").textContent = rub(
      data.orders.length ? sum / data.orders.length : 0,
    );
    $("stockCount").textContent = data.stock.reduce(
      (total, item) => total + (Number(item.qty) || 0),
      0,
    );

    $("recent").innerHTML = data.orders.length
      ? data.orders
          .slice(0, 6)
          .map(
            (order) =>
              `<div class="row"><span>${esc(order.title || order.note || "Заказ")}</span><b>${rub(order.amount)}</b></div>`,
          )
          .join("")
      : '<div class="empty">Продаж пока нет. Добавьте первую запись в разделе «Продажи».</div>';

    $("ordersTable").innerHTML = data.orders.length
      ? `
      <table><thead><tr><th>Дата</th><th>Заказ</th><th>Статус</th><th>Сумма</th><th></th></tr></thead><tbody>
      ${data.orders
        .map((order) => {
          const date = new Date(order.date);
          return `<tr><td>${Number.isNaN(date.getTime()) ? "—" : esc(dateFormatter.format(date))}</td><td>${esc(order.title || order.note || "Заказ")}</td><td><span class="pill">${esc(order.status || "Добавлен вручную")}</span></td><td>${rub(order.amount)}</td><td><button class="btn" data-del-order="${esc(order.id)}">Удалить</button></td></tr>`;
        })
        .join("")}</tbody></table>`
      : '<div class="empty">Нет записей</div>';

    $("stockTable").innerHTML = data.stock.length
      ? `
      <table><thead><tr><th>Название</th><th>Количество</th><th>Содержимое</th><th></th></tr></thead><tbody>
      ${data.stock.map((item) => `<tr><td>${esc(item.name)}</td><td>${esc(item.qty)}</td><td>${esc(String(item.secret || "—").slice(0, 70))}</td><td><button class="btn" data-copy="${esc(item.id)}">Копировать</button> <button class="btn" data-del-stock="${esc(item.id)}">Удалить</button></td></tr>`).join("")}</tbody></table>`
      : '<div class="empty">Склад пуст</div>';

    $("presence").checked = Boolean(data.settings.presence);
    $("welcome").checked = Boolean(data.settings.welcome);
    $("delivery").checked = Boolean(data.settings.delivery);
    $("replyText").value = data.settings.replyText || DEFAULT_REPLY;
    drawChart(data.orders);
  }

  $("addOrder").addEventListener("click", () =>
    modal(
      "Добавить заказ",
      [
        { id: "title", label: "Название товара" },
        { id: "amount", label: "Сумма, ₽", type: "number" },
      ],
      (value) => {
        const amount = Number(value("amount"));
        if (!(amount > 0)) {
          toast("Укажите сумму больше нуля.");
          return false;
        }
        const data = read();
        data.orders.unshift({
          id: randomId(),
          title: value("title").trim(),
          amount,
          status: "Добавлен вручную",
          date: new Date().toISOString(),
        });
        if (!write(data)) return false;
        toast("Заказ добавлен");
        return true;
      },
    ),
  );

  $("addStock").addEventListener("click", () =>
    modal(
      "Добавить товар на склад",
      [
        { id: "name", label: "Название" },
        { id: "qty", label: "Количество", type: "number" },
        { id: "secret", label: "Текст или ссылка", type: "textarea" },
      ],
      (value) => {
        if (!value("name").trim()) {
          toast("Укажите название позиции.");
          return false;
        }
        const data = read();
        data.stock.unshift({
          id: randomId(),
          name: value("name").trim(),
          qty: Math.max(1, Number(value("qty")) || 1),
          secret: value("secret"),
        });
        if (!write(data)) return false;
        toast("Позиция добавлена");
        return true;
      },
    ),
  );

  document.addEventListener("click", async (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    const data = read();
    if (button.dataset.delOrder) {
      data.orders = data.orders.filter(
        (item) => String(item.id) !== button.dataset.delOrder,
      );
      if (write(data)) render();
    }
    if (button.dataset.delStock) {
      data.stock = data.stock.filter(
        (item) => String(item.id) !== button.dataset.delStock,
      );
      if (write(data)) render();
    }
    if (button.dataset.copy) {
      const item = data.stock.find(
        (entry) => String(entry.id) === button.dataset.copy,
      );
      if (!item) return;
      try {
        await navigator.clipboard.writeText(item.secret || "");
        toast("Скопировано");
      } catch (_) {
        toast("Браузер не разрешил доступ к буферу обмена.");
      }
    }
  });

  $("saveAutomation").addEventListener("click", () => {
    const data = read();
    data.settings = {
      ...data.settings,
      presence: $("presence").checked,
      welcome: $("welcome").checked,
      delivery: $("delivery").checked,
      replyText: $("replyText").value,
    };
    if (write(data)) toast("Настройки сохранены локально");
  });

  function syncThemePickers() {
    document.querySelectorAll("[data-theme-picker]").forEach((select) => {
      select.value = window.FPASiteTheme.get();
    });
  }
  document.querySelectorAll("[data-theme-picker]").forEach((select) => {
    select.addEventListener("change", () =>
      window.FPASiteTheme.set(select.value),
    );
  });
  document.addEventListener("fpa:themechange", () => {
    syncThemePickers();
    drawChart(read().orders);
  });
  syncThemePickers();

  function exportData() {
    const blob = new Blob([JSON.stringify(read(), null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "funpay-assistant-data.json";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
  $("exportData").addEventListener("click", exportData);
  $("exportData2").addEventListener("click", exportData);

  $("clearData").addEventListener("click", () => {
    if (!confirm("Удалить все локальные данные сайта?")) return;
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (_) {
      /* Nothing else to clear. */
    }
    render();
    toast("Данные очищены");
  });

  window.addEventListener(
    "resize",
    () => {
      cancelAnimationFrame(resizeFrame);
      resizeFrame = requestAnimationFrame(() => drawChart(read().orders));
    },
    { passive: true },
  );

  render();
})();
