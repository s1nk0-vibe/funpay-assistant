const $ = (id) => document.getElementById(id);
const money = (n) =>
  new Intl.NumberFormat("ru-RU", {
    style: "currency",
    currency: "RUB",
    maximumFractionDigits: 2,
  }).format(n || 0);
async function refresh() {
  const d = await browser.storage.local.get({
    orders: [],
    settings: {
      automationEnabled: false,
      autoWelcome: false,
      commandReplies: false,
    },
  });
  const counted = d.orders.filter(
    (order) => !/^(cancelled|refunded)$/i.test(order.status || ""),
  );
  $("revenue").textContent = money(
    counted.reduce((s, x) => s + Number(x.amount || 0), 0),
  );
  $("count").textContent = d.orders.length;
  $("connection").textContent = d.settings.automationEnabled
    ? "Автоответчик включён"
    : "Автоответчик выключен";
}
$("add").onclick = async () => {
  const amount = Number($("amount").value);
  if (!(amount > 0)) return alert("Укажите сумму больше нуля.");
  const { orders = [] } = await browser.storage.local.get("orders");
  orders.unshift({
    id: crypto.randomUUID(),
    amount,
    note: $("note").value.trim(),
    date: new Date().toISOString(),
    source: "manual",
  });
  await browser.storage.local.set({ orders });
  $("amount").value = "";
  $("note").value = "";
  refresh();
};
$("open").onclick = $("dashboard").onclick = () =>
  browser.runtime.openOptionsPage();
$("funpay").onclick = () =>
  browser.tabs.create({ url: "https://funpay.com/orders/trade" });
refresh();
