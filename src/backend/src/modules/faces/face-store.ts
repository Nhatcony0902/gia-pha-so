import { randomUUID } from "node:crypto";
import { Prisma, type PrismaClient } from "@prisma/client";
import type { FaceBox, FaceDecision, PersonMatch } from "./face-matching.js";

export const FACE_DIMENSIONS = 512;

type SqlClient = Pick<PrismaClient, "$queryRaw" | "$executeRaw" | "$transaction">;

export const faceVectorLiteral = (vector: readonly number[]) => {
  if (vector.length !== FACE_DIMENSIONS)
    throw new Error(`Embedding khuôn mặt có ${vector.length} chiều, cột pgvector cần ${FACE_DIMENSIONS}`);
  if (!vector.every(Number.isFinite)) throw new Error("Embedding khuôn mặt có giá trị không hợp lệ");
  return `[${vector.join(",")}]`;
};

export const parseVector = (text: string) => JSON.parse(text) as number[];

export type NewFace = {
  faceIndex: number;
  bbox: FaceBox;
  detScore: number;
  embedding: readonly number[];
  decision: FaceDecision;
};

export const decisionColumns = (decision: FaceDecision) => ({
  status: decision.status,
  suggestedPersonId: decision.status === "SUGGESTED" ? decision.suggestedPersonId : null,
  score: decision.status === "SUGGESTED" ? decision.score : null,
});

export class FaceStore {
  constructor(private readonly db: SqlClient) {}

  async saveFaces(assetId: string, treeId: string, model: string, faces: NewFace[]) {
    if (!faces.length) return 0;
    const statements = faces.map((face) => {
      const columns = decisionColumns(face.decision);
      return this.db.$executeRaw`
        INSERT INTO "FaceDetection" (
          "id", "assetId", "treeId", "faceIndex", "boxX", "boxY", "boxW", "boxH", "detScore",
          "model", "embedding", "status", "suggestedPersonId", "score", "createdAt", "updatedAt"
        ) VALUES (
          ${randomUUID()}, ${assetId}, ${treeId}, ${face.faceIndex}, ${face.bbox.x}, ${face.bbox.y},
          ${face.bbox.w}, ${face.bbox.h}, ${face.detScore}, ${model},
          ${faceVectorLiteral(face.embedding)}::vector, ${columns.status}::"FaceStatus",
          ${columns.suggestedPersonId}, ${columns.score}, NOW(), NOW()
        )
        ON CONFLICT ("assetId", "treeId", "faceIndex") DO NOTHING`;
    });
    const results = await this.db.$transaction(statements);
    return results.reduce((sum, count) => sum + count, 0);
  }

  async matchConfirmed(treeId: string, model: string, embedding: readonly number[], limit = 10) {
    const literal = faceVectorLiteral(embedding);
    const rows = await this.db.$queryRaw<Array<{ personId: string; score: number }>>`
      SELECT "personId", MAX(1 - ("embedding" <=> ${literal}::vector))::float8 AS score
      FROM "FaceDetection"
      WHERE "treeId" = ${treeId} AND "model" = ${model}
        AND "status" = 'CONFIRMED' AND "personId" IS NOT NULL
      GROUP BY "personId"
      ORDER BY score DESC
      LIMIT ${limit}`;
    return rows.map((row): PersonMatch => ({ personId: row.personId, score: Number(row.score) }));
  }

  async similarPairs(treeId: string, ids: string[], threshold: number) {
    if (ids.length < 2) return [];
    const rows = await this.db.$queryRaw<Array<{ a: string; b: string }>>`
      SELECT a."id" AS a, b."id" AS b
      FROM "FaceDetection" a
      JOIN "FaceDetection" b
        ON b."treeId" = a."treeId" AND b."model" = a."model"
       AND a."id" < b."id" AND a."assetId" <> b."assetId"
      WHERE a."treeId" = ${treeId}
        AND a."id" IN (${Prisma.join(ids)}) AND b."id" IN (${Prisma.join(ids)})
        AND (a."embedding" <=> b."embedding") <= ${1 - threshold}`;
    return rows.map((row): [string, string] => [row.a, row.b]);
  }

  async embeddings(ids: string[]) {
    if (!ids.length) return new Map<string, number[]>();
    const rows = await this.db.$queryRaw<Array<{ id: string; embedding: string }>>`
      SELECT "id", "embedding"::text AS embedding FROM "FaceDetection" WHERE "id" IN (${Prisma.join(ids)})`;
    return new Map(rows.map((row) => [row.id, parseVector(row.embedding)]));
  }
}
