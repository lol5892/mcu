import { test, expect } from "@playwright/test";
test("local archive route and display preferences survive an offline PWA restart", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await expect(page.locator(".project-card").first()).toHaveAttribute(
    "data-project-id",
    "iron-man",
  );
  await page
    .locator('.project-card[data-project-id="iron-man"] .later-button')
    .click();
  await expect(
    page.locator('.project-card[data-project-id="iron-man"]'),
  ).toHaveCount(0);
  await page.getByLabel("Скрыть отложенное", { exact: true }).uncheck();
  await expect(
    page.locator('.project-card[data-project-id="iron-man"] .later-button'),
  ).toHaveAttribute("aria-pressed", "true");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await context.setOffline(true);
  await page.reload();
  await expect(
    page.getByLabel("Скрыть отложенное", { exact: true }),
  ).not.toBeChecked();
  await expect(
    page.locator('.project-card[data-project-id="iron-man"] .later-button'),
  ).toHaveAttribute("aria-pressed", "true");
  await page
    .locator('.project-card[data-project-id="iron-man"] .later-button')
    .click();
  await expect(
    page.locator('.project-card[data-project-id="iron-man"] .later-button'),
  ).toHaveAttribute("aria-pressed", "false");
  await page.reload();
  await expect(
    page.locator('.project-card[data-project-id="iron-man"] .later-button'),
  ).toHaveAttribute("aria-pressed", "false");
  await context.setOffline(false);
});
