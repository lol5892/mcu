import { describe, it, expect } from "vitest";
import {
  catalog,
  emptyEntry,
  markAll,
  selectWatchItems,
  nextRecommendation,
  allRouteItems,
  deferredItems,
  personalRouteStats,
  stats,
} from "../model";
import {
  emptyRoute,
  patchRoute,
  itemDeferred,
  routePatchSatisfied,
  type RouteMap,
} from "../route-state";
import { defaultFilters, normalizeFilters } from "../catalog-preferences";
import { blankSnapshot, type Operation } from "../family/types";
import { applyOptimistic, legacyProjection } from "../family/projection";
import { operationSatisfied } from "../family/reconcile";
const shield = catalog.find((p) => p.id === "shield")!,
  whatif = catalog.find((p) => p.id === "what-if")!,
  iron = catalog.find((p) => p.id === "iron-man")!;
const f = () => ({ ...defaultFilters(), section: "all" as const });
describe("shared family route", () => {
  it("postpones only the selected stable season key and restores its release position", () => {
    const routes: RouteMap = {
      shield: patchRoute(emptyRoute("shield"), { later: true, season: 1 }),
    };
    const baseline = selectWatchItems({}, f());
    const hidden = selectWatchItems({}, f(), undefined, false, routes);
    expect(hidden.some((i) => i.key === "shield:season:1")).toBe(false);
    expect(hidden.some((i) => i.key === "shield:season:2")).toBe(true);
    expect(deferredItems(routes).map((i) => i.key)).toEqual([
      "shield:season:1",
    ]);
    routes.shield = patchRoute(routes.shield, { later: false, season: 1 });
    expect(
      selectWatchItems({}, f(), undefined, false, routes).map((i) => [
        i.key,
        i.position,
      ]),
    ).toEqual(baseline.map((i) => [i.key, i.position]));
  });
  it("postpones a whole series, allows one-season exceptions, and restores the entire series", () => {
    const routes = {
      shield: patchRoute(emptyRoute("shield"), { later: true }),
    };
    expect(deferredItems(routes)).toHaveLength(7);
    routes.shield = patchRoute(routes.shield, { later: false, season: 1 });
    expect(deferredItems(routes).map((i) => i.key)).not.toContain(
      "shield:season:1",
    );
    expect(deferredItems(routes)).toHaveLength(6);
    expect(itemDeferred({ project: shield }, routes)).toBe(false);
    routes.shield = patchRoute(routes.shield, { later: false });
    expect(deferredItems(routes)).toHaveLength(0);
  });
  it("uses the same rules for all films, one-shots, specials, animation and future items", () => {
    for (const p of catalog) {
      const routes = { [p.id]: patchRoute(emptyRoute(p.id), { later: true }) };
      expect(
        allRouteItems()
          .filter((i) => i.project.id === p.id)
          .every((i) => itemDeferred(i, routes)),
      ).toBe(true);
      expect(deferredItems(routes)).toHaveLength(
        p.type === "series" ? p.seasons.length : 1,
      );
    }
  });
  it("leaves postponed items visible when requested but never recommends them", () => {
    const routes = {
      "iron-man": patchRoute(emptyRoute("iron-man"), { later: true }),
    };
    const filters = { ...f(), type: "film", hideDeferred: false };
    expect(
      selectWatchItems({}, filters, undefined, false, routes)[0].project.id,
    ).toBe("iron-man");
    expect(nextRecommendation({}, filters, undefined, routes)?.project.id).toBe(
      "hulk",
    );
    const only = { ...filters, query: "Железный человек", sort: "chronology" };
    expect(
      nextRecommendation({}, only, undefined, routes)?.project.id,
    ).not.toBe("iron-man");
  });
  it("skips deferred seasons even in grouped chronology and phase/rating views", () => {
    const routes = {
      loki: patchRoute(emptyRoute("loki"), { later: true, season: 1 }),
    };
    for (const sort of ["release", "chronology", "phase", "rating", "year"]) {
      expect(
        nextRecommendation(
          {},
          { ...f(), query: "Loki", sort, hideDeferred: false },
          undefined,
          routes,
        )?.season,
      ).toBe(2);
    }
  });
  it("manually includes What If without changing official classification, dates or one-shots", () => {
    const before = JSON.stringify(catalog);
    const filters = { ...f(), section: "route" as const };
    const routes: RouteMap = {
      "what-if": patchRoute(emptyRoute("what-if"), { included: true }),
    };
    const list = selectWatchItems({}, filters, undefined, false, routes);
    expect(
      list
        .filter((i) => i.project.id === "what-if")
        .map((i) => i.season?.number),
    ).toEqual([1, 2, 3]);
    const released = list.map((i) => i.date);
    expect(released).toEqual([...released].sort());
    for (const id of [
      "consultant",
      "thor-hammer",
      "item47",
      "carter-short",
      "king",
    ])
      expect(list.some((i) => i.project.id === id)).toBe(true);
    expect(whatif.section).toBe("animation");
    expect(JSON.stringify(catalog)).toBe(before);
    expect(
      selectWatchItems(
        {},
        { ...filters, section: "main" },
        undefined,
        false,
        routes,
      ).some((i) => i.project.id === "what-if"),
    ).toBe(false);
    routes["what-if"] = patchRoute(routes["what-if"], { included: false });
    expect(
      selectWatchItems({}, filters, undefined, false, routes).some(
        (i) => i.project.id === "what-if",
      ),
    ).toBe(false);
  });
  it("combines later, watched and keep-unrated filters without changing history or global stats", () => {
    const records = {
      "iron-man": {
        ...markAll(iron, emptyEntry(), true),
        anton: 9,
        tanya: null,
        note: "Сохранить",
      },
    };
    const before = JSON.stringify(records),
      global = stats(records);
    const routes = {
      "iron-man": patchRoute(emptyRoute("iron-man"), { later: true }),
    };
    const filters = { ...f(), hideWatched: true, keepWatchedUnrated: true };
    expect(
      selectWatchItems(records, filters, undefined, false, routes).some(
        (i) => i.project.id === "iron-man",
      ),
    ).toBe(false);
    expect(
      selectWatchItems(
        records,
        { ...filters, hideDeferred: false },
        undefined,
        false,
        routes,
      ).some((i) => i.project.id === "iron-man"),
    ).toBe(true);
    expect(stats(records)).toEqual(global);
    expect(JSON.stringify(records)).toBe(before);
  });
  it("counts route progress using seasons, films and specials consistently", () => {
    const routes: RouteMap = {
      "what-if": patchRoute(emptyRoute("what-if"), { included: true }),
    };
    const records = Object.fromEntries(
      catalog.map((p) => [p.id, markAll(p, emptyEntry(), true)]),
    );
    const baseline = personalRouteStats(records, routes);
    expect(baseline.percent).toBe(100);
    expect(baseline.total).toBe(baseline.done);
    expect(baseline.left).toBe(0);
    const unrated = { ...records, "iron-man": emptyEntry() };
    expect(personalRouteStats(unrated, routes).left).toBe(1);
    routes["iron-man"] = patchRoute(emptyRoute("iron-man"), { later: true });
    expect(personalRouteStats(unrated, routes)).toMatchObject({
      total: baseline.total - 1,
      done: baseline.done - 1,
      left: 0,
      deferred: 1,
      percent: 100,
    });
    expect(stats(unrated).done).toBe(stats(records).done - 1);
  });
  it("adds hide-later with a safe default without wiping any previous preference", () => {
    expect(
      normalizeFilters({
        hideWatched: true,
        keepWatchedUnrated: true,
        section: "animation",
        sort: "chronology",
      }),
    ).toMatchObject({
      hideDeferred: true,
      hideWatched: true,
      keepWatchedUnrated: true,
      section: "animation",
      sort: "chronology",
    });
    expect(
      normalizeFilters({ hideDeferred: false, section: "route" }),
    ).toMatchObject({ hideDeferred: false, section: "route" });
    expect(defaultFilters().hideDeferred).toBe(true);
  });
  it("optimistic route operations are separate from watching and reconcile idempotently", () => {
    const s = blankSnapshot();
    s.members = [
      { family_id: "family", user_id: "user", role: "anton", joined_at: "" },
    ];
    s.entries = [
      {
        family_id: "family",
        project_id: "iron-man",
        watched: true,
        watched_date: "2026-11-07",
        note: "Не терять",
        version: 1,
        updated_by: "user",
        updated_at: "",
      },
    ];
    const original = structuredClone(s),
      records = legacyProjection(s, "user");
    const op: Operation = {
      id: "op",
      familyId: "family",
      userId: "user",
      kind: "route",
      target: "shield",
      payload: { later: true, season: 1 },
      expected: 0,
      createdAt: "2026-12-08T12:00:00Z",
      state: "queued",
    };
    const next = applyOptimistic(s, op);
    expect(legacyProjection(next, "user")).toEqual(records);
    expect(s).toEqual(original);
    expect(operationSatisfied(next, { ...op, state: "conflict" })).toBe(true);
    expect(
      operationSatisfied(next, { ...op, payload: { later: true, season: 2 } }),
    ).toBe(false);
    expect(operationSatisfied(next, { ...op, familyId: "foreign" })).toBe(
      false,
    );
    expect(
      routePatchSatisfied(next.routePreferences[0], { family_id: "foreign" }),
    ).toBe(false);
  });
});
