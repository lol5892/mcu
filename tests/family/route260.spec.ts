import { test, expect, type Page } from "@playwright/test";
import { fixture } from "./contract";
async function login(page: Page, email = "anton@example.test") {
  await page.goto("/");
  await page.getByLabel("Email для входа").fill(email);
  await page
    .getByRole("button", { name: "Получить письмо для входа", exact: true })
    .click();
  await page.getByLabel("Код подтверждения").fill("123456");
  await page
    .getByRole("button", { name: "Войти в нашу вселенную", exact: true })
    .click();
  await expect(page.locator(".family-stats")).toBeVisible();
  await page
    .getByRole("navigation", { name: "Главная навигация" })
    .getByRole("button", { name: "Каталог", exact: true })
    .click();
}
function prepare() {
  const b = fixture();
  for (const p of b.profiles.values()) {
    p.welcome_seen_at = "2026-11-08";
    p.onboarding_seen_at = "2026-11-08";
  }
  return b;
}
const card = (p: Page, id: string, season?: number) =>
  p.locator(
    `.project-card[data-project-id="${id}"]${season ? `[data-season="${season}"]` : ""}`,
  );
const later = (p: Page) =>
  p
    .locator(".route-filter-tools")
    .getByRole("button", { name: /Смотреть позже \(/ });
async function shield(page: Page) {
  await page
    .getByRole("group", { name: "Какая вселенная?", exact: true })
    .getByRole("button", { name: "Всё Marvel", exact: true })
    .click();
  await page
    .getByLabel("Что смотреть?", { exact: true })
    .selectOption("series");
  await page.getByLabel("Поиск", { exact: true }).fill("Агенты");
}
test("shared season route, whole-series exceptions, manual inclusion and all-list restore preserve family data", async ({
  browser,
}) => {
  test.setTimeout(90000);
  const b = prepare(),
    ca = await browser.newContext(),
    cb = await browser.newContext();
  await b.connect(ca);
  await b.connect(cb);
  const a = await ca.newPage(),
    c = await cb.newPage();
  const protectedBefore = JSON.stringify({
    ...b.tables,
    mv_route_preferences: [],
  });
  const xp = JSON.stringify(b.legend);
  try {
    await login(a);
    await login(c, "tanya@example.test");
    await shield(a);
    await shield(c);
    await card(a, "shield", 1)
      .getByRole("button", {
        name: "Смотреть позже: Агенты Щ.И.Т. — сезон 1",
        exact: true,
      })
      .click();
    await expect(card(a, "shield", 1)).toHaveCount(0);
    await expect(card(a, "shield", 2)).toHaveCount(1);
    await expect(card(c, "shield", 1)).toHaveCount(0, { timeout: 12000 });
    await expect(later(c)).toHaveText("Смотреть позже (1)");
    await a.getByLabel("Скрыть отложенное", { exact: true }).uncheck();
    await expect(card(a, "shield", 1).locator(".later-button")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await card(a, "shield", 1)
      .getByRole("button", {
        name: "Открыть: Агенты Щ.И.Т. — сезон 1",
        exact: true,
      })
      .click();
    await a
      .getByRole("button", { name: "Отложить весь сериал", exact: true })
      .click();
    await expect(
      a.getByRole("button", { name: "Вернуть сезон 1", exact: true }),
    ).toBeVisible();
    await a
      .getByRole("button", { name: "Вернуть сезон 1", exact: true })
      .click();
    await a.locator(".modal-close").click();
    await a.getByLabel("Скрыть отложенное", { exact: true }).check();
    await expect(card(a, "shield", 1)).toHaveCount(1);
    await expect(card(a, "shield", 2)).toHaveCount(0);
    await expect(later(a)).toHaveText("Смотреть позже (6)");
    await later(a).click();
    await expect(a.locator(".route-manager-item")).toHaveCount(6);
    a.once("dialog", (d) => d.accept());
    await a
      .getByRole("button", { name: "Вернуть всё в маршрут", exact: true })
      .click();
    await expect(a.locator(".route-manager-item")).toHaveCount(0);
    await a.getByRole("button", { name: "Закрыть окно", exact: true }).click();
    await expect(card(a, "shield", 2)).toHaveCount(1);
    await a
      .getByRole("button", { name: "Настроить маршрут", exact: true })
      .click();
    await a.getByLabel("Поиск в маршруте").fill("What If");
    await expect(a.locator(".route-manager-item")).toHaveCount(3);
    await a
      .getByRole("button", {
        name: "Добавить проект в основной маршрут",
        exact: true,
      })
      .first()
      .click();
    await expect(
      a.getByRole("button", {
        name: "Убрать проект из основного маршрута",
        exact: true,
      }),
    ).toHaveCount(3);
    await a.getByRole("button", { name: "Закрыть окно", exact: true }).click();
    await a.getByLabel("Поиск", { exact: true }).fill("Что, если");
    await a
      .getByRole("group", { name: "Какая вселенная?", exact: true })
      .getByRole("button", { name: "Наш маршрут", exact: true })
      .click();
    await expect(a.locator(".project-card")).toHaveCount(3);
    await expect
      .poll(
        () =>
          b.tables.mv_route_preferences.find((r) => r.project_id === "what-if")
            ?.main_included,
      )
      .toBe(true);
    expect(JSON.stringify({ ...b.tables, mv_route_preferences: [] })).toBe(
      protectedBefore,
    );
    expect(JSON.stringify(b.legend)).toBe(xp);
  } finally {
    await ca.close();
    await cb.close();
  }
});
test("offline clock and Undo persist in existing outbox, synchronize once and keep display preferences local", async ({
  browser,
}) => {
  test.setTimeout(60000);
  const b = prepare(),
    ca = await browser.newContext(),
    cb = await browser.newContext();
  await b.connect(ca);
  await b.connect(cb);
  const a = await ca.newPage(),
    c = await cb.newPage();
  try {
    await login(a);
    await login(c, "tanya@example.test");
    await ca.setOffline(true);
    await card(a, "iron-man").locator(".later-button").click();
    await expect(card(a, "iron-man")).toHaveCount(0);
    await a
      .locator(".route-toast")
      .getByRole("button", { name: "Отменить", exact: true })
      .click();
    await expect(card(a, "iron-man")).toHaveCount(1);
    await card(a, "iron-man").locator(".later-button").click();
    await a.getByLabel("Скрыть отложенное", { exact: true }).uncheck();
    await expect(card(a, "iron-man").locator(".later-button")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    // Vite has no service worker: keep only the API unavailable during reload.
    const blockedApi = "**/rest/v1/rpc/mv_route_apply";
    await ca.route(blockedApi, (route) => route.abort());
    await ca.setOffline(false);
    await a.reload();
    await expect(card(a, "iron-man").locator(".later-button")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(
      a.getByLabel("Скрыть отложенное", { exact: true }),
    ).not.toBeChecked();
    await ca.unroute(blockedApi);
    await a.evaluate(() => window.dispatchEvent(new Event("online")));
    await expect
      .poll(
        () =>
          b.tables.mv_route_preferences.find((r) => r.project_id === "iron-man")
            ?.postponed,
        { timeout: 15000 },
      )
      .toBe(true);
    await expect(card(c, "iron-man")).toHaveCount(0, { timeout: 15000 });
    await expect(
      c.getByLabel("Скрыть отложенное", { exact: true }),
    ).toBeChecked();
    await expect
      .poll(async () =>
        a.evaluate(async () => {
          const req = indexedDB.open("our-marvel-family");
          return new Promise<number>((resolve, reject) => {
            req.onerror = () => reject(req.error);
            req.onsuccess = () => {
              const db = req.result;
              const tx = db.transaction("outbox");
              const r = tx.objectStore("outbox").getAll();
              r.onsuccess = () => {
                db.close();
                resolve(r.result.filter((o: any) => o.kind === "route").length);
              };
            };
          });
        }),
      )
      .toBe(0);
    await a.reload();
    await expect(card(a, "iron-man").locator(".later-button")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  } finally {
    await ca.setOffline(false);
    await ca.close();
    await cb.close();
  }
});
test("later list ignores filters, reset preserves it and next recommendation always skips deferred", async ({
  page,
  context,
}) => {
  const b = prepare();
  await b.connect(context);
  await login(page);
  await card(page, "hulk").locator(".later-button").click();
  await expect(later(page)).toHaveText("Смотреть позже (1)");
  await page.getByLabel("Поиск", { exact: true }).fill("несуществующее");
  await later(page).click();
  await expect(page.locator(".route-manager-item")).toHaveCount(1);
  await expect(page.locator(".route-manager-item")).toContainText(
    "Невероятный Халк",
  );
  await page.getByRole("button", { name: "Закрыть окно", exact: true }).click();
  await page
    .getByRole("button", { name: "Сбросить фильтры", exact: true })
    .click();
  await expect(later(page)).toHaveText("Смотреть позже (1)");
  await page.getByLabel("Скрыть отложенное", { exact: true }).uncheck();
  await expect(card(page, "hulk")).toHaveCount(1);
  await page
    .getByRole("navigation", { name: "Главная навигация" })
    .getByRole("button", { name: "Главная", exact: true })
    .click();
  await expect(page.locator(".hero")).not.toContainText("Невероятный Халк");
  await expect(page.locator(".hero")).toContainText("Железный человек 2");
});

test("random selection opens an eligible season even when the sort groups a series into one card", async ({
  page,
  context,
}) => {
  const b = prepare();
  await b.connect(context);
  await login(page);
  await page.getByLabel("Поиск", { exact: true }).fill("Локи");
  await card(page, "loki", 1).locator(".later-button").click();
  await page.getByLabel("Скрыть отложенное", { exact: true }).uncheck();
  await page.getByLabel("Сортировка", { exact: true }).selectOption("year");
  await expect(page.locator(".project-card")).toHaveCount(1);
  await page
    .getByRole("navigation", { name: "Главная навигация" })
    .getByRole("button", { name: "Главная", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Выбрать случайно", exact: true })
    .click();
  await expect(
    page.locator('.detail details[data-season="2"]'),
  ).toHaveAttribute("open", "");
  await expect(
    page.getByRole("button", { name: "Сезон 2, серия 1", exact: true }),
  ).toBeInViewport();
});
