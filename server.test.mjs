import assert from "node:assert/strict";
import { once } from "node:events";
import { after, before, test } from "node:test";
import { server } from "./server.mjs";

let url;

before(async () => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  url = `http://127.0.0.1:${server.address().port}/api/triage`;
});

after(() => new Promise(resolve => server.close(resolve)));

async function post(body) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });
  return { status: response.status, body: await response.json() };
}

for (const body of [
  "", "{", "null", "{}",
  '{"text":null}', '{"text":42}', '{"text":[]}', '{"text":""}', '{"text":"   "}',
]) {
  test(`Некорректное тело запроса ${JSON.stringify(body)}`, async () => {
    assert.deepEqual(await post(body), {
      status: 400,
      body: { status: "invalid_input" },
    });
  });
}

for (const [text, topic] of [
  ["Когда доставка?", "delivery"],
  ["Какова стоимость заказа?", "pricing"],
  ["Как изменить адрес?", "other"],
]) {
  test(`Готовый ответ по теме ${topic}`, async () => {
    assert.deepEqual(await post(JSON.stringify({ text })), {
      status: 200,
      body: { status: "ready", topic, draft: "Спасибо за обращение. Уточним детали заявки." },
    });
  });
}

for (const text of ["[error]", "[bad-json]", "[bad-topic]", "[empty-draft]", "[timeout]"]) {
  test(`Ручной разбор при сбое ${text}`, async () => {
    const start = performance.now();
    assert.deepEqual(await post(JSON.stringify({ text })), {
      status: 200,
      body: { status: "manual_review", topic: null, draft: null },
    });
    if (text === "[timeout]") {
      // Оставляем запас на HTTP и нагрузку в CI, но не ждём все 1200 мс имитатора.
      assert.ok(performance.now() - start < 900, "Превышено время ожидания модели");
    }
  });
}
