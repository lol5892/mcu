import { test, expect } from "@playwright/test";
import { setup, noOverflow, safeArea } from "./helpers";
test("route clock touch targets, independent season controls and later manager fit both iPhones", async ({
  page,
  context,
}, info) => {
  await setup(page, context);
  await safeArea(page);
  const first = page.locator(".project-card").first();
  const clock = first.locator(".later-button");
  const g = await clock.evaluate((b) => {
    const s = b.querySelector("svg")!.getBoundingClientRect(),
      r = b.getBoundingClientRect(),
      f = b
        .parentElement!.querySelector(".favorite-button")!
        .getBoundingClientRect();
    return {
      w: r.width,
      h: r.height,
      sw: s.width,
      sh: s.height,
      dx: s.x + s.width / 2 - r.x - r.width / 2,
      dy: s.y + s.height / 2 - r.y - r.height / 2,
      overlap:
        r.top < f.bottom &&
        r.bottom > f.top &&
        r.left < f.right &&
        r.right > f.left,
    };
  });
  expect(g.w).toBe(44);
  expect(g.h).toBe(44);
  expect(g.sw).toBe(18);
  expect(g.sh).toBe(18);
  expect(Math.abs(g.dx)).toBeLessThan(0.5);
  expect(Math.abs(g.dy)).toBeLessThan(0.5);
  expect(g.overlap).toBe(false);
  await clock.click();
  await expect(first).not.toHaveAttribute("data-project-id", "iron-man");
  await page.getByLabel("Скрыть отложенное", { exact: true }).uncheck();
  await expect(page.locator(".later-button.is-later")).toHaveCount(1);
  const viewport = page.viewportSize()!;
  for (const width of [320, 375, 390, 393, 402, 414, 428, 430, 440]) {
    await page.setViewportSize({ width, height: viewport.height });
    await noOverflow(page);
  }
  await page.setViewportSize(viewport);
  await page.locator(".collection-controls").scrollIntoViewIfNeeded();
  await page.screenshot({
    path: `docs/v2.6.0/after/${info.project.name}-filters.png`,
    scale: "css",
  });
  await page
    .locator(".route-filter-tools")
    .getByRole("button", { name: "Смотреть позже (1)", exact: true })
    .click();
  await expect(page.locator(".route-manager-item")).toHaveCount(1);
  await noOverflow(page);
  await page.screenshot({
    path: `docs/v2.6.0/after/${info.project.name}-later.png`,
    scale: "css",
  });
  await page.getByRole("button", { name: "Закрыть окно", exact: true }).click();
  await page
    .getByRole("navigation", { name: "Главная навигация" })
    .getByRole("button", { name: "Каталог", exact: true })
    .click();
  await page.getByLabel("Поиск", { exact: true }).fill("Локи");
  await expect(page.locator(".project-card")).toHaveCount(2);
  await page
    .getByRole("button", { name: "Открыть: Локи — сезон 1", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Отложить весь сериал", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Вернуть сезон 1", exact: true })
    .click();
  await noOverflow(page);
  await page
    .getByRole("button", { name: "Отложить сезон 1", exact: true })
    .scrollIntoViewIfNeeded();
  await page.screenshot({
    path: `docs/v2.6.0/after/${info.project.name}-season.png`,
    scale: "css",
  });
});
