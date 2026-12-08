import type { Project, WatchItem } from "./model";

export type RoutePreference = {
  project_id: string;
  postponed: boolean;
  season_overrides: Record<string, boolean>;
  main_included: boolean;
  version: number;
  family_id: string;
  updated_by: string;
  updated_at: string;
};
export type RouteMap = Record<string, RoutePreference>;
export const emptyRoute = (id: string): RoutePreference => ({
  project_id: id,
  postponed: false,
  season_overrides: {},
  main_included: false,
  version: 0,
  family_id: "local",
  updated_by: "local",
  updated_at: "",
});
export const routeMap = (rows: RoutePreference[]): RouteMap =>
  Object.fromEntries(rows.map((row) => [row.project_id, row]));
export function seasonDeferred(
  row: RoutePreference | undefined,
  season: number,
) {
  return row?.season_overrides[String(season)] ?? row?.postponed ?? false;
}
export function itemDeferred(
  item: Pick<WatchItem, "project" | "season">,
  routes: RouteMap,
) {
  const row = routes[item.project.id];
  if (item.season) return seasonDeferred(row, item.season.number);
  if (item.project.type === "series")
    return (
      item.project.seasons.length > 0 &&
      item.project.seasons.every((s) => seasonDeferred(row, s.number))
    );
  return row?.postponed ?? false;
}
export function patchRoute(
  row: RoutePreference,
  patch: Record<string, unknown>,
): RoutePreference {
  if (typeof patch.included === "boolean")
    return { ...row, main_included: patch.included };
  if (typeof patch.later !== "boolean") return row;
  const season = Number(patch.season || 0);
  if (season > 0)
    return {
      ...row,
      season_overrides: {
        ...row.season_overrides,
        [String(season)]: patch.later,
      },
    };
  return {
    ...row,
    postponed: patch.later,
    season_overrides: patch.seasons
      ? { ...(patch.seasons as Record<string, boolean>) }
      : {},
  };
}
export function routePatchSatisfied(
  row: RoutePreference,
  patch: Record<string, unknown>,
) {
  const allowed = [
    "later",
    "season",
    "seasons",
    "included",
    "base_later",
    "base_parent",
    "base_included",
  ];
  if (
    !Object.keys(patch).length ||
    Object.keys(patch).some((k) => !allowed.includes(k))
  )
    return false;
  if (typeof patch.included === "boolean")
    return row.main_included === patch.included;
  if (typeof patch.later !== "boolean") return false;
  if (Number(patch.season) > 0)
    return seasonDeferred(row, Number(patch.season)) === patch.later;
  return (
    row.postponed === patch.later &&
    JSON.stringify(Object.entries(row.season_overrides).sort()) ===
      JSON.stringify(
        Object.entries((patch.seasons || {}) as Record<string, boolean>).sort(),
      )
  );
}
export function withRouteBase(
  row: RoutePreference,
  patch: Record<string, unknown>,
) {
  if (typeof patch.included === "boolean")
    return { ...patch, base_included: row.main_included };
  if (Number(patch.season) > 0)
    return {
      ...patch,
      base_later: seasonDeferred(row, Number(patch.season)),
      base_parent: row.postponed,
    };
  return patch;
}
export function inPersonalRoute(p: Project, routes: RouteMap) {
  return p.section === "main" || Boolean(routes[p.id]?.main_included);
}
