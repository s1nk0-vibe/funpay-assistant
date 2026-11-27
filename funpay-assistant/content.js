(() => {
  "use strict";

  if (window.__FUNPAY_ASSISTANT_V2__) return;
  window.__FUNPAY_ASSISTANT_V2__ = true;

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [
    ...root.querySelectorAll(selector),
  ];
  const norm = (value) =>
    String(value || "")
      .replace(/\s+/g, " ")
      .trim();
  const randomId = () =>
    globalThis.crypto?.randomUUID?.() ||
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

  let settings = null;
  let scanTimer = null;
  let initialized = false;
  let pageKey = "";
  let salesSignature = "";
  let scanning = false;
  let seenNodes = new WeakMap();
  let salesQueue = Promise.resolve();

  const emit = (kind, details = {}, notify = "") => {
    browser.runtime
      .sendMessage({ type: "FPA_EVENT", event: { kind, ...details }, notify })
      .catch(() => {});
  };

  function orderIdFromUrl(url = location.href) {
    const match = url.match(/\/orders\/([A-Za-z0-9_-]+)/i);
    return match ? match[1].replace(/^#/, "") : "";
  }

  function findOrderId(text = "") {
    const match =
      String(text).match(/(?:заказ|order)?\s*#\s*([A-Za-z0-9_-]{5,})/i) ||
      String(text).match(/\/orders\/([A-Za-z0-9_-]{5,})/i);
    return match ? match[1] : orderIdFromUrl();
  }

  function messageFingerprint(node) {
    const identity =
      node.getAttribute("data-message-id") ||
      node.getAttribute("data-id") ||
      node.id ||
      norm($(".chat-msg-date, .chat-msg-time", node)?.textContent || "");
    return `${identity}:${messageText(node)}`;
  }

  function composer() {
    return $(
      ".chat-form textarea, .chat-input textarea, textarea[name='content'], textarea[name='message'], .chat-form [contenteditable='true'], .chat-input [contenteditable='true'], textarea",
    );
  }

  function setComposerValue(element, value) {
    element.focus();
    if (element.isContentEditable) {
      element.textContent = value;
      element.dispatchEvent(
        new InputEvent("input", {
          bubbles: true,
          inputType: "insertText",
          data: value,
        }),
      );
      return;
    }
    const setter = Object.getOwnPropertyDescriptor(
      Object.getPrototypeOf(element),
      "value",
    )?.set;
    if (setter) setter.call(element, value);
    else element.value = value;
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
  }

  async function sendViaVisibleChat(text) {
    const input = composer();
    if (!input || !text) return false;
    const form = input.closest("form") || $(".chat-form");
    const button =
      form?.querySelector(
        "button[type='submit'], input[type='submit'], .chat-form-btn, .chat-send-btn, button.btn-primary",
      ) || $(".chat-form button[type='submit'], .chat-send-btn");
    if (!button || button.disabled) return false;
    setComposerValue(input, text);
    await new Promise((resolve) => setTimeout(resolve, 180));
    button.click();
    return true;
  }

  function messageNodes() {
    return $$(
      ".chat-msg-item, .chat-message, .chat-msg, [data-message-id]",
    ).filter((element) => norm(element.innerText || element.textContent));
  }

  function authorName(node) {
    const element = $(
      ".chat-msg-author, .chat-msg-name, .media-user-name, .chat-message-author, a[href*='/users/']",
      node,
    );
    return norm(element?.innerText || element?.textContent || "");
  }

  function isIncoming(node) {
    const className = String(node.className || "").toLowerCase();
    if (
      /(outgoing|message-out|is-author|from-me|my-message|seller-message)/.test(
        className,
      )
    )
      return false;
    if (
      /(incoming|message-in|opponent|buyer-message|other-message)/.test(
        className,
      )
    )
      return true;
    const current = norm(
      $(".user-link-name, .user-profile-name, .user-link")?.textContent || "",
    );
    const author = authorName(node);
    return Boolean(
      current && author && author.toLowerCase() !== current.toLowerCase(),
    );
  }

  function messageText(node) {
    const element = $(
      ".chat-msg-text, .chat-msg-body, .message-text, .chat-message-text",
      node,
    );
    return norm(
      element?.innerText ||
        element?.textContent ||
        node.innerText ||
        node.textContent,
    );
  }

  function getStatusFor(id) {
    if (!id) return null;
    const urlId = orderIdFromUrl();
    let scope = null;
    if (urlId && urlId.toLowerCase() === id.toLowerCase()) {
      scope = document.body;
    } else {
      const link = $$("a[href*='/orders/']").find((anchor) => {
        const match = anchor.href.match(/\/orders\/([A-Za-z0-9_-]+)/i);
        return match && match[1].toLowerCase() === id.toLowerCase();
      });
      if (link)
        scope =
          link.closest(".tc-item, .order-item, .order, .media, .list-item") ||
          link.parentElement?.parentElement;
    }
    if (!scope) return null;
    const body = norm(scope.innerText || scope.textContent || "").toLowerCase();
    // Negative statuses must be checked before "оплачен", which is their substring.
    const checks = [
      [/заказ\s+(?:выполнен|заверш[её]н)|completed|finished/i, "выполнен"],
      [/отмен[её]н|cancelled/i, "отменён"],
      [/возврат|refunded/i, "возврат оформлен"],
      [
        /ожидает\s+оплаты|не\s+оплачен|awaiting\s+payment|waiting\s+for\s+payment/i,
        "ожидает оплаты",
      ],
      [/выполняется|в работе|processing|in progress/i, "в работе"],
      [/оплачен|paid|payment received/i, "оплачен, ожидает выполнения"],
    ];
    for (const [pattern, label] of checks) if (pattern.test(body)) return label;
    return null;
  }

  function isPresenceQuestion(text) {
    const normalized = norm(text)
      .toLowerCase()
      .replace(/[!?.,…]+$/g, "");
    return (
      /^(?:ты\s+тут|вы\s+тут|тут\s+кто|ау+|алло|есть\s+кто|есть\s+кто-нибудь|на\s+месте|продавец\s+тут|вы\s+на\s+месте|ты\s+онлайн|вы\s+онлайн|ответишь|ответьте|можно\s+ответ|hello|are\s+you\s+there|u\s+there)(?:\s|$)/i.test(
        normalized,
      ) ||
      /^(?:ты|вы)\s+(?:здесь|тут)\??$/i.test(normalized) ||
      /^(?:есть|онлайн)\??$/i.test(normalized)
    );
  }

  function currentChatKey() {
    const id = orderIdFromUrl();
    if (id) return `order:${id}`;
    const user = norm(
      $(".user-link-name, .user-profile-name, .user-link")?.textContent || "",
    );
    return `chat:${user || location.pathname + location.search}`;
  }

  async function handlePresenceQuestion(text) {
    if (
      !settings?.automationEnabled ||
      !settings?.presenceReplies ||
      !isPresenceQuestion(text)
    )
      return false;
    const chatKey = currentChatKey();
    const state = await browser.storage.local.get({ presenceCooldowns: {} });
    const cooldowns = state.presenceCooldowns || {};
    if (Date.now() - Number(cooldowns[chatKey] || 0) < 10 * 60 * 1000)
      return true;
    const reply =
      settings.presenceReplyText ||
      "Я — бот-автоответчик. Продавец скоро придёт, обычно в течение 15–30 минут.";
    const sent = await sendViaVisibleChat(reply);
    if (sent) {
      await browser.storage.local.set({
        presenceCooldowns: { ...cooldowns, [chatKey]: Date.now() },
      });
      emit(
        "presence_reply",
        { chatKey },
        "Отправлен автоответ о присутствии продавца",
      );
    } else {
      emit("send_failed", { reason: "presence_reply_failed" });
    }
    return true;
  }

  function currentOrderTitles(orderId) {
    if (!orderId || orderIdFromUrl().toLowerCase() !== orderId.toLowerCase())
      return [];
    const scope =
      $(".order-page, .order-card, .order-info, .order") || document;
    const selectors =
      "[data-order-title], [data-lot-title], .order-title, .order-name, .lot-title, .tc-desc, .tc-item-title, h1";
    return [
      ...new Set(
        $$(selectors, scope)
          .map((element) =>
            norm(
              element.getAttribute("data-order-title") || element.textContent,
            ),
          )
          .filter(Boolean),
      ),
    ];
  }

  async function handleGuideDelivery(orderId, sourceText) {
    if (
      !settings?.automationEnabled ||
      !settings?.autoGuideDelivery ||
      !orderId
    )
      return false;
    const data = await browser.storage.local.get({
      deliveryRules: [],
      handledDelivery: [],
    });
    const handled = new Set(data.handledDelivery || []);
    if (handled.has(orderId)) return false;

    // Only an exact normalized title on the open order page is accepted.
    const titles = currentOrderTitles(orderId).map((title) =>
      title.toLowerCase(),
    );
    const matches = (data.deliveryRules || []).filter(
      (rule) =>
        rule.enabled &&
        rule.link &&
        titles.includes(norm(rule.matchTitle).toLowerCase()),
    );
    if (
      matches.length !== 1 ||
      !/^https:\/\/telegra\.ph\//i.test(matches[0].link)
    )
      return false;

    const rule = matches[0];
    const message = `Спасибо за покупку! Ваш цифровой материал:\n${rule.link}\n\nЕсли ссылка не открывается, напишите продавцу в этом чате.`;
    const sent = await sendViaVisibleChat(message);
    if (sent) {
      await browser.storage.local.set({
        handledDelivery: [...handled, orderId].slice(-500),
      });
      emit(
        "guide_delivered",
        { orderId, title: rule.matchTitle },
        `Ссылка на цифровой гайд отправлена по заказу #${orderId}`,
      );
      return true;
    }
    emit("send_failed", { orderId, reason: "guide_delivery_failed" });
    return false;
  }

  async function handleIncoming(node) {
    const text = messageText(node);
    if (!text || !isIncoming(node)) return;
    const presenceKey =
      node.getAttribute("data-message-id") ||
      node.getAttribute("data-id") ||
      node.id ||
      norm($(".chat-msg-date, .chat-msg-time", node)?.textContent || "") ||
      text;
    const presenceState = await browser.storage.local.get({
      handledPresenceMessages: [],
    });
    const handledPresence = new Set(
      presenceState.handledPresenceMessages || [],
    );
    if (!handledPresence.has(String(presenceKey))) {
      const handled = await handlePresenceQuestion(text);
      if (handled) {
        await browser.storage.local.set({
          handledPresenceMessages: [
            ...handledPresence,
            String(presenceKey),
          ].slice(-500),
        });
      }
    }

    const command = text.match(/^!статус(?:\s+#?([A-Za-z0-9_-]{5,}))?\s*$/i);
    if (!command || !settings?.automationEnabled || !settings?.commandReplies)
      return;

    const chatContextId = orderIdFromUrl();
    const requestedId = command[1] || chatContextId;
    if (
      !requestedId ||
      (chatContextId &&
        requestedId.toLowerCase() !== chatContextId.toLowerCase())
    ) {
      emit("command_ignored", { command: text, reason: "order_mismatch" });
      return;
    }
    const identity =
      node.getAttribute("data-message-id") ||
      node.getAttribute("data-id") ||
      node.id ||
      norm($(".chat-msg-date, .chat-msg-time", node)?.textContent || "") ||
      randomId();
    const key = `${requestedId}:${identity}:${text.toLowerCase()}`;
    const data = await browser.storage.local.get({ handledCommands: [] });
    if ((data.handledCommands || []).includes(key)) return;

    const status = getStatusFor(requestedId);
    const reply = status
      ? `Статус заказа #${requestedId}: ${status}.\nАктуальная информация отображается на странице FunPay.`
      : `Заказ #${requestedId} найден, но статус не удалось достоверно прочитать из открытой страницы FunPay. Пожалуйста, проверьте страницу заказа.`;
    const sent = await sendViaVisibleChat(reply);
    if (sent) {
      await browser.storage.local.set({
        handledCommands: [...(data.handledCommands || []), key].slice(-500),
      });
      emit(
        "status_reply",
        { orderId: requestedId, status: status || "unknown" },
        `Отправлен ответ по заказу #${requestedId}`,
      );
    } else {
      emit("send_failed", {
        orderId: requestedId,
        reason: "chat_composer_not_found",
      });
    }
  }

  async function handlePaidEvent(node) {
    const text = messageText(node);
    if (
      !/(заказ\s+оплачен|оплатил\s+заказ|order\s+paid|payment\s+received)/i.test(
        text,
      )
    )
      return;
    const id = findOrderId(text);
    if (!id || !settings?.automationEnabled) return;
    if (await handleGuideDelivery(id, text)) return;
    if (!settings?.autoWelcome) return;

    const data = await browser.storage.local.get({ handledWelcome: [] });
    if ((data.handledWelcome || []).includes(id)) return;
    const template =
      settings.welcomeText ||
      "Здравствуйте! Спасибо за заказ #{orderId}. Для проверки напишите !статус #{orderId}";
    const sent = await sendViaVisibleChat(template.replaceAll("{orderId}", id));
    if (sent) {
      await browser.storage.local.set({
        handledWelcome: [...(data.handledWelcome || []), id].slice(-500),
      });
      emit(
        "welcome_sent",
        { orderId: id },
        `Отправлено приветствие по заказу #${id}`,
      );
    } else {
      emit("send_failed", { orderId: id, reason: "chat_composer_not_found" });
    }
  }

  function collectSales() {
    if (!/\/orders\/trade/.test(location.pathname)) return [];
    const found = new Map();
    for (const anchor of $$("a[href*='/orders/']")) {
      const match = anchor.href.match(/\/orders\/([A-Za-z0-9_-]{5,})/);
      if (!match) continue;
      const card =
        anchor.closest(".tc-item, .order-item, .order, .list-item, .media") ||
        anchor.parentElement?.parentElement;
      if (!card) continue;
      const text = norm(card.innerText || "");
      if (!text || found.has(match[1])) continue;
      const price = text.match(/([\d\s.,]+)\s*(₽|руб\.?|RUB)/i);
      const amount = price
        ? Number(price[1].replace(/\s/g, "").replace(",", "."))
        : 0;
      const lower = text.toLowerCase();
      const status = /отмен[её]н|cancelled/i.test(lower)
        ? "cancelled"
        : /возврат|refunded/i.test(lower)
          ? "refunded"
          : /выполнен|заверш[её]н|completed/i.test(lower)
            ? "completed"
            : /оплачен|paid/i.test(lower)
              ? "paid"
              : "unknown";
      found.set(match[1], {
        id: match[1],
        amount,
        status,
        title: text.slice(0, 220),
        source: "funpay-visible-list",
        seenAt: new Date().toISOString(),
      });
    }
    return [...found.values()];
  }

  function syncSales(items) {
    if (!items.length) return;
    const signature = JSON.stringify(
      items.map(({ id, amount, status, title }) => [id, amount, status, title]),
    );
    if (signature === salesSignature) return;
    salesSignature = signature;
    const operation = salesQueue.then(async () => {
      const data = await browser.storage.local.get({ orders: [] });
      const oldOrders = data.orders || [];
      const byId = new Map(
        oldOrders.map((order) => [String(order.funpayId || order.id), order]),
      );
      const foundIds = new Set(items.map((item) => item.id));
      const updated = items.map((item) => {
        const old = byId.get(item.id) || {};
        return { ...old, ...item, date: old.date || item.seenAt };
      });
      const preserved = oldOrders.filter(
        (order) => !foundIds.has(String(order.funpayId || order.id)),
      );
      await browser.storage.local.set({
        orders: [...updated, ...preserved].slice(0, 1000),
      });
      emit("orders_synced", { count: items.length });
    });
    salesQueue = operation.catch(() => {
      salesSignature = "";
    });
  }

  async function scan() {
    if (scanning || !settings) return;
    scanning = true;
    try {
      const nextPageKey = location.pathname + location.search;
      if (nextPageKey !== pageKey) {
        pageKey = nextPageKey;
        initialized = false;
        seenNodes = new WeakMap();
      }
      const nodes = messageNodes();
      if (!initialized) {
        nodes.forEach((node) => seenNodes.set(node, messageFingerprint(node)));
        initialized = true;
        syncSales(collectSales());
        emit("page_connected", {
          page: location.pathname,
          hasChat: Boolean(composer()),
          orderId: orderIdFromUrl() || null,
        });
        return;
      }
      for (const node of nodes) {
        const fingerprint = messageFingerprint(node);
        if (seenNodes.get(node) === fingerprint) continue;
        seenNodes.set(node, fingerprint);
        await handlePaidEvent(node);
        await handleIncoming(node);
      }
      syncSales(collectSales());
    } finally {
      scanning = false;
    }
  }

  function setField(element, value) {
    if (!element || value == null) return false;
    element.focus();
    const prototype =
      element.tagName === "TEXTAREA"
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
    if (setter) setter.call(element, String(value));
    else element.value = String(value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }

  function fieldLabel(element) {
    const id = element.id;
    const label = id ? $(`label[for='${CSS.escape(id)}']`) : null;
    return norm(
      [
        label?.innerText,
        element.getAttribute("aria-label"),
        element.getAttribute("placeholder"),
        element.getAttribute("name"),
        element.getAttribute("data-name"),
      ]
        .filter(Boolean)
        .join(" "),
    ).toLowerCase();
  }

  function fillListingForm(draft) {
    const fields = $$(
      "input:not([type=hidden]):not([type=submit]):not([type=button]), textarea",
    );
    const find = (tests) =>
      fields.find((element) =>
        tests.some((pattern) => pattern.test(fieldLabel(element))),
      );
    const title = find([/назван|заголов|title|summary/]);
    const description = find([/описан|description|details|text/]);
    const price =
      find([/цен|price|cost/]) ||
      fields.find((element) => element.type === "number");
    const english = find([/english|англ/]);
    let filled = 0;
    if (title && setField(title, draft.title)) filled++;
    if (
      description &&
      description !== title &&
      setField(description, draft.description)
    )
      filled++;
    if (price && setField(price, draft.price)) filled++;
    if (english && english !== description && setField(english, draft.english))
      filled++;
    if (!filled) {
      return {
        ok: false,
        error:
          "Не удалось определить поля. Откройте именно форму создания предложения FunPay.",
      };
    }
    return { ok: true, filled, warning: "Публикация не выполнялась" };
  }

  browser.runtime.onMessage.addListener((message) => {
    if (message?.type === "FPA_FILL_LISTING") {
      return Promise.resolve()
        .then(() => fillListingForm(message.draft || {}))
        .catch((error) => ({
          ok: false,
          error: `Ошибка заполнения: ${error?.message || error}`,
        }));
    }
    return undefined;
  });

  (async () => {
    try {
      settings =
        (await browser.runtime.sendMessage({ type: "FPA_GET_SETTINGS" })) || {};
    } catch (_) {
      settings = {};
    }
    await scan();

    const observer = new MutationObserver(() => {
      clearTimeout(scanTimer);
      scanTimer = setTimeout(scan, 450);
    });
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    setInterval(() => {
      if (!document.hidden) scan();
    }, 15000);
  })();

  browser.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.settings)
      settings = changes.settings.newValue || {};
  });
})();
