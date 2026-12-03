import { useQuery } from "@tanstack/react-query";
import { isTreeSuspended } from "../lib/api/client";
import type {
  DeathDate,
  PartialDate,
  PersonNode,
  PersonPrivacyField,
} from "@family-tree/shared-types";
import {
  deathDateSolar,
  formatDeathDate,
  formatLunar,
  formatPartialDate,
  lunarAnniversaryOf,
} from "@family-tree/shared-types/person";
import { Search, Users } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Avatar } from "../components/ui/Avatar";
import { getPublicPerson, getPublicTree } from "../features/sharing/api";
import { personFieldLabel } from "../features/sharing/person-fields";
import { DialogShell } from "../features/family-tree/ManagementDialogs";
import { MapLink } from "../features/location/MapLink";
import { formInputClass, surfaceCardClass } from "../lib/ui-classes";

const year = (value: PartialDate | null) => (value ? String(value.year) : "?");

/** Xem gia phả công khai, không cần đăng nhập. Chỉ có thông tin Công khai. */
export function PublicTreePage() {
  const { treeId = "" } = useParams();
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const tree = useQuery({
    queryKey: ["public-tree", treeId],
    queryFn: () => getPublicTree(treeId),
    retry: false,
  });
  const generations = useMemo(() => {
    if (!tree.data) return [];
    const parents = new Map<string, string[]>();
    for (const edge of tree.data.edges)
      if (edge.type === "PARENT_CHILD")
        parents.set(edge.toPersonId, [
          ...(parents.get(edge.toPersonId) ?? []),
          edge.fromPersonId,
        ]);
    const depth = new Map<string, number>();
    const depthOf = (id: string, seen = new Set<string>()): number => {
      if (depth.has(id)) return depth.get(id)!;
      if (seen.has(id)) return 0;
      seen.add(id);
      const value = Math.max(
        0,
        ...(parents.get(id) ?? []).map((parent) => depthOf(parent, seen) + 1),
      );
      depth.set(id, value);
      return value;
    };
    const keyword = search.trim().toLocaleLowerCase("vi");
    const groups = new Map<number, PersonNode[]>();
    for (const person of tree.data.nodes) {
      if (keyword && !person.fullName.toLocaleLowerCase("vi").includes(keyword))
        continue;
      const generation = depthOf(person.id);
      groups.set(generation, [...(groups.get(generation) ?? []), person]);
    }
    return [...groups.entries()].sort(([a], [b]) => a - b);
  }, [tree.data, search]);

  if (tree.isLoading)
    return <main className="p-8 text-center">Đang mở gia phả…</main>;
  if (tree.isError || !tree.data)
    return (
      <main className="grid min-h-[calc(100vh-var(--app-header-h))] place-items-center bg-surface-page p-8 text-center">
        <div>
          {isTreeSuspended(tree.error) ? (
            <>
              <h1 className="font-display text-2xl">Gia phả đang bị tạm khóa</h1>
              <p>Quản trị viên đang tạm khóa gia phả này nên tạm thời không xem được.</p>
            </>
          ) : (
            <>
              <h1 className="font-display text-2xl">Gia phả không công khai</h1>
              <p>Gia phả không tồn tại hoặc chỉ dành cho thành viên.</p>
            </>
          )}
          <Link to="/auth?mode=login">Đăng nhập</Link>
        </div>
      </main>
    );
  const data = tree.data;
  return (
    <main className="min-h-[calc(100vh-var(--app-header-h))] bg-surface-page px-4 py-6 text-ink md:px-8">
      <section className={`${surfaceCardClass} mb-5 overflow-hidden`}>
        {data.tree.coverUrl && (
          <img src={data.tree.coverUrl} alt="" className="h-40 w-full object-cover" />
        )}
        <div className="grid gap-2 p-5">
          <p className="m-0 text-xs font-bold text-accent">
            Gia phả công khai
          </p>
          <h1 className="m-0 font-display text-3xl">{data.tree.name}</h1>
          <p className="m-0 flex flex-wrap gap-3 text-sm text-ink-muted">
            {data.tree.originPlace && <span>{data.tree.originPlace}</span>}
            <span className="inline-flex items-center gap-1">
              <Users size={14} /> {data.tree.personCount} người
            </span>
            {data.tree.location && <MapLink point={data.tree.location} directions />}
          </p>
          {data.tree.description && (
            <p className="m-0 max-w-3xl whitespace-pre-line text-sm">
              {data.tree.description}
            </p>
          )}
        </div>
      </section>
      <label className="relative mb-5 block max-w-sm">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-subtle" />
        <input
          type="search"
          className={`${formInputClass} pl-10`}
          placeholder="Tìm theo tên…"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </label>
      <div className="grid gap-5">
        {generations.map(([generation, persons]) => (
          <section key={generation} className={`${surfaceCardClass} p-5`}>
            <h2 className="mt-0 mb-3 font-display text-xl">Đời thứ {generation + 1}</h2>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {persons.map((person) => (
                <button
                  key={person.id}
                  type="button"
                  onClick={() => setSelected(person.id)}
                  className="flex cursor-pointer items-center gap-3 rounded-xl border border-border-default bg-white p-3 text-left hover:border-accent"
                >
                  <Avatar
                    name={person.fullName}
                    src={person.avatarUrl}
                    gender={person.gender}
                    deceased={person.isDeceased}
                    size="md"
                  />
                  <span className="min-w-0 text-sm">
                    <strong className="block truncate">
                      <small className="mr-1 font-normal text-ink-subtle">
                        #{person.code}
                      </small>
                      {person.fullName}
                    </strong>
                    <span className="text-ink-subtle">
                      {person.birthDate || person.isDeceased
                        ? `${year(person.birthDate)}${person.isDeceased ? ` – ${year(deathDateSolar(person.deathDate))}` : ""}`
                        : ""}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
      {selected && (
        <PublicPersonDialog
          treeId={treeId}
          personId={selected}
          onClose={() => setSelected(null)}
        />
      )}
    </main>
  );
}

function PublicPersonDialog({
  treeId,
  personId,
  onClose,
}: {
  treeId: string;
  personId: string;
  onClose: () => void;
}) {
  const person = useQuery({
    queryKey: ["public-person", treeId, personId],
    queryFn: () => getPublicPerson(treeId, personId),
  });
  const show = (key: PersonPrivacyField, value: unknown): string => {
    if (key === "birthDate") return formatPartialDate(value as PartialDate) ?? "";
    if (key === "deathDate") {
      const death = value as DeathDate;
      const lunar = lunarAnniversaryOf({ deathDate: death });
      return [
        formatDeathDate(death),
        lunar ? `Ngày giỗ: ${formatLunar(lunar.day, lunar.month, false)}` : null,
      ]
        .filter(Boolean)
        .join("\n");
    }
    if (value && typeof value === "object")
      return Object.entries(value)
        .map(([label, url]) => `${label}: ${String(url)}`)
        .join("\n");
    return String(value);
  };
  return (
    <DialogShell title={person.data?.fullName ?? "Thành viên"} onClose={onClose}>
      {person.isLoading && <p>Đang tải…</p>}
      {person.data && (
        <dl className="m-0 grid gap-2 text-sm sm:grid-cols-[12rem_1fr]">
          {(Object.entries(person.data.fields) as Array<[PersonPrivacyField, unknown]>).map(
            ([key, value]) => (
              <div key={key} className="contents">
                <dt className="font-semibold text-ink-muted">{personFieldLabel[key]}</dt>
                <dd className="m-0 whitespace-pre-line">{show(key, value)}</dd>
              </div>
            ),
          )}
          {!Object.keys(person.data.fields).length && (
            <p className="m-0 text-ink-subtle">Không có thông tin công khai.</p>
          )}
        </dl>
      )}
    </DialogShell>
  );
}
