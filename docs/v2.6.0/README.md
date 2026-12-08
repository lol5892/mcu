# 2.6.0 — Наша вселенная, наши правила

Private family release; public beta 3.0 is untouched. Backup tag: `backup/pre-2.6.0-20261208` (2.5.5 / 470acc0).

## Behavior

Clock buttons defer a film, special/One-Shot or one season. Series detail can defer/restore all seasons, then restore one season independently. Whole-series preference is inherited by future seasons; explicit season overrides win. Existing catalogue IDs and release dates remain authoritative. Stable keys are `project:season:number`.

“Скрыть отложенное” defaults to enabled and is a device-only catalogue preference; both earlier watched/rating controls remain unchanged. Disabling visibility hiding never enables automatic recommendation/random selection of deferred works. Opening and starting one manually remains possible.

“Наш маршрут” contains the main catalogue plus manually included supplemental projects. “Основная КВМ” remains the unmodified official catalogue section. Use “Настроить маршрут” to include What If (all seasons) or any other supplemental project; this does not assert canon status. All five One-Shots remain in main. No series is automatically excluded.

“Смотреть позже (N)” lists every deferred canonical unit, independent of catalogue scope, watched/rating/type/search filters. It has its own search. Resetting catalogue filters preserves the list. Restore all asks once; each project is durably queued independently so partial offline saves remain visible/recoverable rather than pretending a remote transaction succeeded.

Route progress counts released films/specials and seasons once each; it excludes deferred elements and includes manually added projects. The separate later count covers the entire catalogue, including projects outside the route and future releases. Original Marvel statistics, 82 trophy rules and XP are unchanged. A deferred work is never marked watched.

## Storage and concurrent edits

Additive `mv_route_preferences` table, one row per family/project: parent postponed flag, season exceptions, main inclusion, version, actor/time. Family RLS; authenticated SELECT only, no direct client writes. `mv_route_apply` derives membership from Auth, validates catalogue IDs/seasons and payloads, and uses the existing operation UUID receipts and advisory locks. Same request is idempotent. Disjoint season/inclusion changes merge using checked base values. Conflicting stale edits to a whole project or the same field require the existing synchronization review; no silent last-write overwrite.

FamilyProvider uses its existing IndexedDB outbox, optimistic projection, cache, polling and Realtime subscription. Offline route intents persist across reload; queued Undo follows the original action. Local archive mode has a separate IndexedDB preference store and is never silently copied to a family. Errors retain queued intentions and remain visible in Sync. No route operation calls the trophy refresh or creates notification/push events. Family data export includes route rows and pending route intents.

## Migration and rollback

Test the complete migration chain and `supabase/tests/route260.sql` on isolated PostgreSQL 17 (`npm run test:sql`). Tests cover auth/foreign-family isolation, payload rejection, idempotency, concurrency, exceptions, repeat migration and unchanged watching/ratings/impressions/trophy/notification records.

Before production application: capture schema/function hashes, protected row inventories/digests and private row backup outside Git (mode 0600, directory 0700). Production migration only adds the table, family-read policy, authenticated RPC and Realtime publication membership. It does not replace `mv_apply`, alter existing tables, or modify any existing family rows. Supabase applies the migration transactionally. Production accounts are never used as test fixtures.

Rollback: keep the new table and data. For UI rollback, first let pending route actions synchronize, then revert only the presentation while retaining route outbox dispatch/cache handling until no old device has queued route actions. Do not blindly deploy 2.5.5 to devices with pending route operations. No DROP, DELETE or replay of historical rewards is necessary. A subsequent forward fix is preferable to discarding shared route state.

## Physical device check

Automated Chromium/WebKit use 414×896 and 402×874 viewports; these are not physical iPhone tests. On Anton’s/Tanya’s installed PWAs: wait for safe automatic update, defer one season, check the partner update, undo, disable/re-enable hiding, include What If, test airplane-mode queue and reconnection, check safe areas and search keyboard. Reinstallation, Safari cleanup and signing out are unnecessary.
