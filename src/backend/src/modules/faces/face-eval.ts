import type { DetectResult } from "./face-client.js";
import { classifyFaces, usableFace, type FaceThresholds, type PersonMatch } from "./face-matching.js";

export type EvalPhoto = {
  id: string;
  people: string[] | null;
  bootstrap?: string;
  hidden?: boolean;
  detected: DetectResult;
};

export type EvalCounts = {
  suggestCorrect: number;
  suggestWrong: number;
  confidentCorrect: number;
  confidentWrong: number;
  missed: number;
  expected: number;
  unassigned: number;
};

export type EvalDetail = {
  photo: string;
  faceIndex: number;
  status: "SUGGESTED" | "UNASSIGNED";
  person: string | null;
  score: number | null;
  best: PersonMatch | null;
  correct: boolean | null;
};

const dot = (a: readonly number[], b: readonly number[]) => {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i]! * b[i]!;
  return sum;
};

export function bootstrapSamples(photos: EvalPhoto[], t: FaceThresholds) {
  const samples: Array<{ personId: string; embedding: number[] }> = [];
  for (const photo of photos) {
    if (!photo.bootstrap) continue;
    const faces = photo.detected.faces.filter((f) => usableFace(f, photo.detected, t));
    const biggest = faces.sort((a, b) => b.bbox.w * b.bbox.h - a.bbox.w * a.bbox.h)[0];
    if (biggest) samples.push({ personId: photo.bootstrap, embedding: biggest.embedding });
  }
  return samples;
}

export function evaluate(photos: EvalPhoto[], t: FaceThresholds) {
  const samples = bootstrapSamples(photos, t);
  const known = new Set(samples.map((s) => s.personId));
  const counts: EvalCounts = {
    suggestCorrect: 0,
    suggestWrong: 0,
    confidentCorrect: 0,
    confidentWrong: 0,
    missed: 0,
    expected: 0,
    unassigned: 0,
  };
  const details: EvalDetail[] = [];
  for (const photo of photos) {
    if (photo.bootstrap || photo.hidden) continue;
    const faces = photo.detected.faces.filter((f) => usableFace(f, photo.detected, t));
    const matches = faces.map((face) => {
      const best = new Map<string, number>();
      for (const sample of samples) {
        const score = dot(face.embedding, sample.embedding);
        if (score > (best.get(sample.personId) ?? -Infinity)) best.set(sample.personId, score);
      }
      return [...best].map(([personId, score]) => ({ personId, score })).sort((a, b) => b.score - a.score);
    });
    const decisions = classifyFaces(matches, t);
    const people = new Set(photo.people ?? []);
    const found = new Set<string>();
    decisions.forEach((decision, faceIndex) => {
      const person = decision.status === "SUGGESTED" ? decision.suggestedPersonId : null;
      const correct = person === null ? null : people.has(person);
      if (decision.status === "SUGGESTED") {
        correct ? counts.suggestCorrect++ : counts.suggestWrong++;
        if (decision.confident) correct ? counts.confidentCorrect++ : counts.confidentWrong++;
      } else counts.unassigned++;
      if (person && correct) found.add(person);
      details.push({
        photo: photo.id,
        faceIndex,
        status: decision.status,
        person,
        score: decision.status === "SUGGESTED" ? decision.score : null,
        best: matches[faceIndex]![0] ?? null,
        correct,
      });
    });
    for (const person of people) {
      if (!known.has(person)) continue;
      counts.expected++;
      if (!found.has(person)) counts.missed++;
    }
  }
  return { counts, details, samples: samples.length };
}
