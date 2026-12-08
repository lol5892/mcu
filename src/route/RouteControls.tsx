import { useEffect, useMemo, useRef, useState } from "react";
import { Clock3, ListFilter, Plus, Undo2, X } from "lucide-react";
import {
  allRouteItems,
  deferredItems,
  itemProgress,
  personalRouteStats,
  type Project,
  type Records,
  type Season,
  type WatchItem,
} from "../model";
import { itemDeferred, seasonDeferred, inPersonalRoute } from "../route-state";
import { useRoutes } from "./RouteProvider";
import { Sheet, useAction, Feedback } from "../family/ui";
const base = import.meta.env.BASE_URL;
export function LaterButton({
  project,
  season,
}: {
  project: Project;
  season?: Season;
}) {
  const route = useRoutes(),
    a = useAction(),
    later = itemDeferred({ project, season }, route.routes);
  const name = `${project.title}${season ? ` — сезон ${season.number}` : ""}`;
  return (
    <button
      className={`later-button ${later ? "is-later" : ""}`}
      aria-pressed={later}
      aria-label={`${later ? "Вернуть в маршрут" : "Смотреть позже"}: ${name}`}
      title={later ? "Вернуть в маршрут" : "Смотреть позже"}
      disabled={!route.ready || a.busy}
      onClick={(e) => {
        e.stopPropagation();
        void a.run(() => route.later({ project, season }));
      }}
    >
      <Clock3 width={18} height={18} />
    </button>
  );
}
export function LaterBadge({
  project,
  season,
}: {
  project: Project;
  season?: Season;
}) {
  const route = useRoutes();
  if (itemDeferred({ project, season }, route.routes))
    return <small className="later-badge">Смотреть позже</small>;
  if (
    !season &&
    project.type === "series" &&
    project.seasons.some((s) =>
      seasonDeferred(route.routes[project.id], s.number),
    )
  )
    return (
      <small className="later-badge">Часть сезонов — смотреть позже</small>
    );
  return null;
}
export function RouteProjectControls({ project }: { project: Project }) {
  const route = useRoutes(),
    a = useAction(),
    all = itemDeferred({ project }, route.routes),
    some =
      project.type === "series"
        ? project.seasons.some((s) =>
            seasonDeferred(route.routes[project.id], s.number),
          )
        : all;
  return (
    <section className="route-project-tools">
      <h3>Наш маршрут</h3>
      {project.type === "series" ? (
        <div className="route-actions">
          <button
            disabled={!route.ready || a.busy || all}
            onClick={() =>
              void a.run(() => route.setProjectLater(project, true))
            }
          >
            <Clock3 size={16} />
            Отложить весь сериал
          </button>
          <button
            disabled={!route.ready || a.busy || !some}
            onClick={() =>
              void a.run(() => route.setProjectLater(project, false))
            }
          >
            <Undo2 size={16} />
            Вернуть весь сериал
          </button>
        </div>
      ) : (
        <button
          className="wide-button"
          disabled={!route.ready || a.busy}
          onClick={() => void a.run(() => route.later({ project }))}
        >
          <Clock3 size={16} />
          {all ? "Вернуть в маршрут" : "Смотреть позже"}
        </button>
      )}
      {project.section !== "main" && project.section !== "future" && (
        <button
          className="wide-button"
          disabled={!route.ready || a.busy}
          onClick={() =>
            void a.run(() =>
              route.include(project, !route.routes[project.id]?.main_included),
            )
          }
        >
          <Plus size={16} />
          {route.routes[project.id]?.main_included
            ? "Убрать из основного маршрута"
            : "Добавить в основной маршрут"}
        </button>
      )}
      <Feedback text={a.feedback} />
    </section>
  );
}
export function SeasonRouteButton({
  project,
  season,
}: {
  project: Project;
  season: Season;
}) {
  const route = useRoutes(),
    a = useAction(),
    later = seasonDeferred(route.routes[project.id], season.number);
  return (
    <button
      className={`season-later ${later ? "is-later" : ""}`}
      disabled={!route.ready || a.busy}
      onClick={() => void a.run(() => route.later({ project, season }))}
      aria-label={`${later ? "Вернуть" : "Отложить"} сезон ${season.number}`}
    >
      <Clock3 width={15} height={15} />
      {later ? "Вернуть сезон" : "Смотреть позже"}
    </button>
  );
}
export function CurrentRouteProgress({ records }: { records: Records }) {
  const route = useRoutes();
  const s = useMemo(
    () => personalRouteStats(records, route.routes),
    [records, route.routes],
  );
  return (
    <section className="current-route" aria-label="Наш текущий маршрут">
      <div>
        <strong>Наш текущий маршрут</strong>
        <b>{s.percent}%</b>
      </div>
      <progress max={100} value={s.percent} />
      <div className="current-route-counts">
        <span>В маршруте: {s.total}</span>
        <span>Просмотрено: {s.done}</span>
        <span>Осталось: {s.left}</span>
        <span>Смотреть позже: {s.deferred}</span>
      </div>
      <small>
        Основная КВМ и добавленные вами истории. Единица — фильм, спецвыпуск или
        сезон; список «позже» учитывает всю коллекцию.
      </small>
    </section>
  );
}
export function RouteFilterTools({
  open,
}: {
  open: (mode: "later" | "all") => void;
}) {
  const route = useRoutes(),
    count = useMemo(() => deferredItems(route.routes).length, [route.routes]);
  return (
    <>
      <div className="route-filter-tools">
        <button onClick={() => open("later")}>
          <Clock3 size={16} />
          Смотреть позже ({count})
        </button>
        <button onClick={() => open("all")}>
          <ListFilter size={16} />
          Настроить маршрут
        </button>
      </div>
      {route.pending && (
        <small className="route-sync-state" role="status">
          Маршрут сохранён на устройстве · ожидает синхронизации
        </small>
      )}
      {route.error && (
        <p role="alert" className="form-message">
          {route.error}
        </p>
      )}
    </>
  );
}
export function RouteToast() {
  const route = useRoutes(),
    a = useAction();
  if (!route.toast) return null;
  return (
    <aside className="route-toast" role="status">
      <Clock3 size={20} />
      <div>
        {route.toast.text}
        {route.pending && (
          <small>Изменение сохранено на устройстве и ждёт синхронизации.</small>
        )}
        <Feedback text={a.feedback} />
      </div>
      {route.toast.undo && (
        <button
          disabled={a.busy}
          onClick={() => void a.run(route.toast!.undo!)}
        >
          Отменить
        </button>
      )}
      <button aria-label="Скрыть уведомление маршрута" onClick={route.dismiss}>
        <X size={15} />
      </button>
    </aside>
  );
}
export function RouteManager({
  mode,
  close,
  onProject,
  records,
}: {
  mode: "later" | "all";
  close: () => void;
  onProject: (project: Project, season?: number) => void;
  records: Records;
}) {
  const route = useRoutes(),
    a = useAction(),
    [query, setQuery] = useState(""),
    ref = useRef<HTMLDivElement>(null);
  const all = useMemo(
    () => (mode === "later" ? deferredItems(route.routes) : allRouteItems()),
    [mode, route.routes],
  );
  const q = query.toLocaleLowerCase("ru").replace(/ё/g, "е").trim();
  const shown = all.filter((item) =>
    `${item.project.title} ${item.project.original} ${item.season ? `сезон ${item.season.number}` : ""}`
      .toLocaleLowerCase("ru")
      .replace(/ё/g, "е")
      .includes(q),
  );
  useEffect(() => {
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const previous = document.activeElement as HTMLElement;
    ref.current?.querySelector<HTMLButtonElement>("header button")?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      if (e.key === "Tab") {
        const fields = ref.current?.querySelectorAll<HTMLElement>(
          "button:not(:disabled),input",
        );
        if (!fields?.length) return;
        const first = fields[0],
          last = fields[fields.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", key);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener("keydown", key);
      previous?.focus();
    };
  }, []);
  return (
    <div ref={ref} className="route-manager">
      <Sheet
        title={mode === "later" ? "Смотреть позже" : "Настроить маршрут"}
        close={close}
      >
        <p>
          {mode === "later"
            ? "Все отложенные истории, независимо от фильтров каталога."
            : "Добавляйте истории из других разделов в «Наш маршрут». Официальная классификация каталога не меняется."}
        </p>
        <input
          className="text-input"
          aria-label="Поиск в маршруте"
          placeholder="Название фильма, сериала или сезона"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {mode === "later" && (
          <button
            className="wide-button"
            disabled={a.busy || !all.length}
            onClick={() => {
              if (
                window.confirm(
                  `Вернуть все отложенные элементы (${all.length}) в маршрут?`,
                )
              )
                void a.run(route.restoreAll);
            }}
          >
            <Undo2 size={16} />
            Вернуть всё в маршрут
          </button>
        )}
        <Feedback text={a.feedback} />
        <div className="route-manager-list">
          {shown.map((item) => {
            const { project, season } = item;
            const later = itemDeferred(item, route.routes),
              pr = itemProgress(item, records[project.id]);
            return (
              <article
                className="route-manager-item"
                key={item.key}
                data-route-key={item.key}
              >
                <button
                  className="route-item-cover"
                  aria-label={`Открыть в каталоге: ${project.title}${season ? ` — сезон ${season.number}` : ""}`}
                  onClick={() => {
                    close();
                    onProject(project, season?.number);
                  }}
                >
                  <img
                    src={base + project.poster}
                    alt=""
                    loading="lazy"
                    onError={(e) => {
                      if (!e.currentTarget.src.endsWith("/cover-fallback.svg"))
                        e.currentTarget.src = base + "cover-fallback.svg";
                    }}
                  />
                </button>
                <div>
                  <strong>
                    {project.title}
                    {season ? ` · сезон ${season.number}` : ""}
                  </strong>
                  <small>
                    {item.date.slice(0, 4)} ·{" "}
                    {season
                      ? "Сезон сериала"
                      : project.type === "film"
                        ? "Фильм"
                        : "Спецвыпуск"}{" "}
                    · {pr.done}/{pr.total} {season ? "серий" : "просмотров"}
                  </small>
                  <button
                    disabled={a.busy || !route.ready}
                    onClick={() => void a.run(() => route.later(item))}
                  >
                    {later ? "Вернуть в маршрут" : "Смотреть позже"}
                  </button>
                  {project.section !== "main" &&
                    project.section !== "future" && (
                      <button
                        disabled={a.busy || !route.ready}
                        onClick={() =>
                          void a.run(() =>
                            route.include(
                              project,
                              !route.routes[project.id]?.main_included,
                            ),
                          )
                        }
                      >
                        {inPersonalRoute(project, route.routes)
                          ? "Убрать проект из основного маршрута"
                          : "Добавить проект в основной маршрут"}
                      </button>
                    )}
                </div>
              </article>
            );
          })}
          {!shown.length && (
            <p>
              {query
                ? "Ничего не найдено."
                : mode === "later"
                  ? "Здесь пока нет отложенных историй."
                  : "Нет подходящих историй."}
            </p>
          )}
        </div>
      </Sheet>
    </div>
  );
}
