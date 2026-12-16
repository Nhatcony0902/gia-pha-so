export type FaceThresholds = {
  suggest: number;
  confident: number;
  margin: number;
  cluster: number;
  minDetScore: number;
  minFacePx: number;
};

export const DEFAULT_THRESHOLDS: FaceThresholds = {
  suggest: 0.35,
  confident: 0.5,
  margin: 0.05,
  cluster: 0.45,
  minDetScore: 0.6,
  minFacePx: 36,
};

const ENV_KEYS: Record<keyof FaceThresholds, string> = {
  suggest: "FACE_SUGGEST_THRESHOLD",
  confident: "FACE_CONFIDENT_THRESHOLD",
  margin: "FACE_CONFIDENT_MARGIN",
  cluster: "FACE_CLUSTER_THRESHOLD",
  minDetScore: "FACE_MIN_DET_SCORE",
  minFacePx: "FACE_MIN_FACE_PX",
};

export function thresholdsFromEnv(env: NodeJS.ProcessEnv = process.env): FaceThresholds {
  const result = { ...DEFAULT_THRESHOLDS };
  for (const key of Object.keys(ENV_KEYS) as Array<keyof FaceThresholds>) {
    const raw = env[ENV_KEYS[key]]?.trim();
    if (!raw) continue;
    const value = Number(raw);
    if (!Number.isFinite(value)) throw new Error(`${ENV_KEYS[key]}=${raw} không phải số`);
    result[key] = value;
  }
  return validThresholds(result);
}

export function validThresholds(t: FaceThresholds): FaceThresholds {
  const unit = (value: number) => value > 0 && value < 1;
  if (!unit(t.suggest) || !unit(t.confident) || !unit(t.cluster))
    throw new Error("Ngưỡng khuôn mặt phải nằm trong (0, 1)");
  if (t.suggest > t.confident)
    throw new Error("FACE_SUGGEST_THRESHOLD phải nhỏ hơn hoặc bằng FACE_CONFIDENT_THRESHOLD");
  if (t.margin < 0 || t.margin >= 1) throw new Error("FACE_CONFIDENT_MARGIN phải trong [0, 1)");
  if (t.minDetScore < 0 || t.minDetScore >= 1)
    throw new Error("FACE_MIN_DET_SCORE phải trong [0, 1)");
  if (t.minFacePx < 0) throw new Error("FACE_MIN_FACE_PX không được âm");
  return t;
}

export type FaceBox = { x: number; y: number; w: number; h: number };

export function usableFace(
  face: { bbox: FaceBox; score: number },
  image: { width: number; height: number },
  t: FaceThresholds,
) {
  if (face.score < t.minDetScore) return false;
  const side = Math.min(face.bbox.w * image.width, face.bbox.h * image.height);
  return side >= t.minFacePx;
}

export type PersonMatch = { personId: string; score: number };

export type FaceDecision =
  | { status: "SUGGESTED"; suggestedPersonId: string; score: number; confident: boolean }
  | { status: "UNASSIGNED" };

function bestPerPerson(matches: PersonMatch[]) {
  const best = new Map<string, number>();
  for (const match of matches)
    if (Number.isFinite(match.score) && match.score > (best.get(match.personId) ?? -Infinity))
      best.set(match.personId, match.score);
  return [...best].map(([personId, score]) => ({ personId, score })).sort((a, b) => b.score - a.score);
}

export function classifyFaces(
  matches: PersonMatch[][],
  t: FaceThresholds,
  taken: ReadonlySet<string> = new Set(),
): FaceDecision[] {
  const ranked = matches.map(bestPerPerson);
  const pairs = ranked
    .flatMap((candidates, face) =>
      candidates
        .filter((c) => c.score >= t.suggest && !taken.has(c.personId))
        .map((c) => ({ face, ...c })),
    )
    .sort((a, b) => b.score - a.score || a.face - b.face || a.personId.localeCompare(b.personId));
  const decisions: FaceDecision[] = matches.map(() => ({ status: "UNASSIGNED" }));
  const decided = new Set<number>();
  const used = new Set<string>();
  for (const pair of pairs) {
    if (decided.has(pair.face) || used.has(pair.personId)) continue;
    decided.add(pair.face);
    used.add(pair.personId);
    const runnerUp = ranked[pair.face]!.find((c) => c.personId !== pair.personId)?.score ?? -Infinity;
    decisions[pair.face] = {
      status: "SUGGESTED",
      suggestedPersonId: pair.personId,
      score: pair.score,
      confident: pair.score >= t.confident && pair.score - runnerUp >= t.margin,
    };
  }
  return decisions;
}

export function clusterFaces(ids: string[], pairs: Array<[string, string]>): string[][] {
  const parent = new Map(ids.map((id) => [id, id]));
  const find = (id: string): string => {
    let root = id;
    while (parent.get(root) !== root) root = parent.get(root)!;
    let node = id;
    while (parent.get(node) !== root) {
      const next = parent.get(node)!;
      parent.set(node, root);
      node = next;
    }
    return root;
  };
  for (const [a, b] of pairs) {
    if (!parent.has(a) || !parent.has(b)) continue;
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(rb, ra);
  }
  const groups = new Map<string, string[]>();
  for (const id of ids) {
    const root = find(id);
    const group = groups.get(root);
    if (group) group.push(id);
    else groups.set(root, [id]);
  }
  return [...groups.values()].sort((a, b) => b.length - a.length);
}

export function groupSuggestion(faces: Array<{ suggestedPersonId: string | null; score: number | null }>) {
  const votes = new Map<string, { count: number; best: number }>();
  for (const face of faces) {
    if (!face.suggestedPersonId) continue;
    const vote = votes.get(face.suggestedPersonId) ?? { count: 0, best: -Infinity };
    vote.count += 1;
    vote.best = Math.max(vote.best, face.score ?? -Infinity);
    votes.set(face.suggestedPersonId, vote);
  }
  const ranked = [...votes].sort(
    ([a, x], [b, y]) => y.count - x.count || y.best - x.best || a.localeCompare(b),
  );
  return ranked[0]?.[0] ?? null;
}
