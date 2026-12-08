import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { openDB } from "idb";
import { useFamily } from "../family/FamilyProvider";
import { catalog, deferredItems, type Project, type WatchItem } from "../model";
import {
  emptyRoute,
  itemDeferred,
  patchRoute,
  routeMap,
  seasonDeferred,
  withRouteBase,
  type RouteMap,
  type RoutePreference,
} from "../route-state";
import { errorText } from "../family/client";
const db = () =>
  openDB("our-marvel-route", 1, {
    upgrade(d) {
      d.createObjectStore("preferences");
    },
  });
type Toast = { text: string; undo?: () => Promise<void> };
type RoutesContext = {
  routes: RouteMap;
  ready: boolean;
  error: string;
  toast: Toast | null;
  dismiss: () => void;
  later: (item: Pick<WatchItem, "project" | "season">) => Promise<void>;
  setProjectLater: (p: Project, later: boolean) => Promise<void>;
  include: (p: Project, included: boolean) => Promise<void>;
  restoreAll: () => Promise<void>;
  shared: boolean;
  pending: boolean;
};
const Context = createContext<RoutesContext | null>(null);
export function useRoutes() {
  const c = useContext(Context);
  if (!c) throw Error("RouteProvider missing");
  return c;
}
export function RouteProvider({ children }: { children: ReactNode }) {
  const family = useFamily(),
    familyRef = useRef(family);
  familyRef.current = family;
  const shared = Boolean(family.user && family.familyId && !family.localMode);
  const [local, setLocal] = useState<RoutePreference[]>([]),
    localRef = useRef(local);
  localRef.current = local;
  const [ready, setReady] = useState(false),
    [error, setError] = useState(""),
    [toast, setToast] = useState<Toast | null>(null);
  const chain = useRef(Promise.resolve());
  useEffect(() => {
    if (shared) return;
    let active = true;
    void db()
      .then(async (d) => {
        const rows = await d.get("preferences", "local");
        d.close();
        if (active) {
          const valid = Array.isArray(rows)
            ? rows.filter(
                (r) =>
                  r &&
                  catalog.some((p) => p.id === r.project_id) &&
                  typeof r.postponed === "boolean" &&
                  typeof r.main_included === "boolean" &&
                  r.season_overrides &&
                  typeof r.season_overrides === "object",
              )
            : [];
          localRef.current = valid;
          setLocal(valid);
          setReady(true);
        }
      })
      .catch(() => {
        if (active) {
          setReady(true);
          setError("Не удалось открыть настройки маршрута на устройстве.");
        }
      });
    return () => {
      active = false;
    };
  }, [shared]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 8000);
    return () => clearTimeout(t);
  }, [toast]);
  const routes = useMemo(
    () => routeMap(shared ? family.snapshot.routePreferences : local),
    [shared, family.snapshot.routePreferences, local],
  );
  async function write(
    id: string,
    payload: Record<string, unknown>,
    expected?: number,
  ) {
    const f = familyRef.current;
    if (f.user && f.familyId && !f.localMode) {
      await f.mutate("route", id, payload, expected);
      return;
    }
    const row =
      localRef.current.find((r) => r.project_id === id) || emptyRoute(id);
    if (expected !== undefined && row.version !== expected)
      throw Error(
        "Маршрут уже изменён. Повторите действие по актуальным данным.",
      );
    const next = patchRoute(row, payload);
    next.version = row.version + 1;
    next.updated_at = new Date().toISOString();
    const rows = [...localRef.current.filter((r) => r.project_id !== id), next];
    const d = await db();
    await d.put("preferences", rows, "local");
    d.close();
    localRef.current = rows;
    setLocal(rows);
  }
  function current(id: string) {
    const f = familyRef.current;
    return (
      (f.user && f.familyId && !f.localMode
        ? f.snapshot.routePreferences
        : localRef.current
      ).find((r) => r.project_id === id) || emptyRoute(id)
    );
  }
  async function perform(
    id: string,
    payload: Record<string, unknown>,
    text?: string,
  ) {
    const before = structuredClone(current(id)),
      after = patchRoute(before, payload);
    await write(id, withRouteBase(before, payload), before.version);
    setError("");
    if (text) {
      const reverse =
        typeof payload.included === "boolean"
          ? { included: before.main_included }
          : Number(payload.season) > 0
            ? {
                later: seasonDeferred(before, Number(payload.season)),
                season: Number(payload.season),
              }
            : { later: before.postponed, seasons: before.season_overrides };
      setToast({
        text,
        undo: () =>
          enqueue(async () => {
            await write(id, withRouteBase(after, reverse), before.version + 1);
            setToast({ text: "Изменение маршрута отменено" });
          }),
      });
    }
  }
  function enqueue(action: () => Promise<void>): Promise<void> {
    const task = chain.current
      .catch(() => {})
      .then(action)
      .catch((e) => {
        setError(errorText(e));
        throw e;
      });
    chain.current = task;
    return task;
  }
  const value: RoutesContext = {
    routes,
    ready: shared ? family.ready : ready,
    error,
    toast,
    dismiss: () => setToast(null),
    shared,
    pending: family.operations.some((o) => o.kind === "route"),
    later: (item) =>
      enqueue(() => {
        const row = current(item.project.id),
          later = itemDeferred(item, { [item.project.id]: row });
        return perform(
          item.project.id,
          {
            later: !later,
            ...(item.season ? { season: item.season.number } : {}),
          },
          later
            ? "Возвращено в текущий маршрут"
            : "Добавлено в список „Смотреть позже“",
        );
      }),
    setProjectLater: (p, later) =>
      enqueue(() =>
        perform(
          p.id,
          { later },
          later
            ? "Добавлено в список „Смотреть позже“"
            : "Весь проект возвращён в маршрут",
        ),
      ),
    include: (p, included) =>
      enqueue(() =>
        perform(
          p.id,
          { included },
          included
            ? "Добавлено в наш основной маршрут"
            : "Убрано из основного маршрута; история сохранена",
        ),
      ),
    restoreAll: () =>
      enqueue(async () => {
        const f = familyRef.current;
        const rows =
          f.user && f.familyId && !f.localMode
            ? f.snapshot.routePreferences
            : localRef.current;
        const ids = new Set(
          deferredItems(routeMap(rows)).map((item) => item.project.id),
        );
        for (const id of ids) await perform(id, { later: false });
        setToast({ text: "Отложенные истории возвращены в маршрут" });
      }),
  };
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
