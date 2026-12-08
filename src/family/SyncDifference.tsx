import type { Operation, Snapshot } from "./types";

export function SyncDifference({
  op,
  snapshot,
}: {
  op: Operation;
  snapshot: Snapshot | null;
}) {
  if (op.state !== "conflict") return null;
  let row: Record<string, unknown> | undefined;
  let fields: [string, string][] = [];
  if (op.kind === "route") {
    const preference = snapshot?.routePreferences.find(
      (r) => r.family_id === op.familyId && r.project_id === op.target,
    );
    const value =
      typeof op.payload.included === "boolean"
        ? preference?.main_included
        : Number(op.payload.season) > 0
          ? (preference?.season_overrides[String(op.payload.season)] ??
            preference?.postponed)
          : preference?.postponed;
    return (
      <div className="sync-difference">
        <strong>
          {typeof op.payload.included === "boolean"
            ? "В основном маршруте"
            : `Смотреть позже${op.payload.season ? ` · сезон ${op.payload.season}` : ""}`}
        </strong>
        <p>
          На этом телефоне:{" "}
          {(op.payload.included ?? op.payload.later) ? "Да" : "Нет"}
        </p>
        <p>В общем маршруте: {value ? "Да" : "Нет"}</p>
        <p>
          Сохраните вариант ниже, снимите конфликт и повторите действие по
          актуальному маршруту.
        </p>
      </div>
    );
  }
  if (op.kind === "rating") {
    row = snapshot?.ratings.find(
      (r) =>
        r.user_id === op.userId &&
        r.family_id === op.familyId &&
        r.project_id === op.target &&
        r.season === (op.payload.season ?? 0),
    );
    fields = [
      ["score", "Оценка"],
      ["favorite", "Избранное"],
    ];
  } else if (op.kind === "entry") {
    row = snapshot?.entries.find(
      (r) => r.family_id === op.familyId && r.project_id === op.target,
    );
    fields = [
      ["watched", "Просмотрено"],
      ["watched_date", "Дата просмотра"],
      ["note", "Заметка"],
    ];
  } else if (op.kind === "episode") {
    row = snapshot?.episodes.find(
      (r) =>
        r.family_id === op.familyId &&
        r.project_id === op.target &&
        r.season === op.payload.season &&
        r.episode === op.payload.episode,
    );
    fields = [
      [
        "watched",
        `Сезон ${op.payload.season}, серия ${op.payload.episode}: просмотрено`,
      ],
    ];
  }
  const format = (v: unknown) =>
    v === undefined || v === null || v === ""
      ? "Не задано"
      : typeof v === "boolean"
        ? v
          ? "Да"
          : "Нет"
        : String(v).slice(0, 200) + (String(v).length > 200 ? "…" : "");
  return (
    <>
      {fields
        .filter(([key]) => Object.hasOwn(op.payload, key))
        .map(([key, label]) => (
          <div key={key} className="sync-difference">
            <strong>{label}</strong>
            <p>На этом телефоне: {format(op.payload[key])}</p>
            <p>
              В общем списке:{" "}
              {snapshot
                ? format(row?.[key])
                : "Подключитесь к интернету для проверки"}
            </p>
          </div>
        ))}
    </>
  );
}
export const actionName = (kind: string) =>
  ({
    route: "Наш маршрут",
    entry: "Отметка о просмотре",
    episode: "Просмотр серии",
    rating: "Личная оценка",
    message: "Сообщение",
    letter: "Письмо",
    event: "Киновечер",
    session: "Совместный просмотр",
    moment: "Воспоминание",
    reaction: "Реакция",
  })[kind] || "Изменение";
