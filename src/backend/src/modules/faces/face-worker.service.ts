import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { PrismaService } from "../database/prisma.service.js";
import { FaceServiceError, HttpFaceDetector, faceServiceUrl } from "./face-client.js";
import { faceTreesOf, type FaceAssetFields } from "./face-eligibility.js";
import { thresholdsFromEnv } from "./face-matching.js";
import { FaceProcessor } from "./face-processor.js";
import { createImageFetcher } from "./image-fetch.js";

const TICK_MS = 10_000;
const BATCH = 10;
export const FACE_JOB_MAX_ATTEMPTS = 5;
export const FACE_JOB_RETRY_DELAYS_MS = [60_000, 5 * 60_000, 30 * 60_000, 2 * 60 * 60_000];
const LEASE_MS = 5 * 60_000;
const KEEP_DONE_MS = 7 * 24 * 60 * 60_000;
const CLEANUP_EVERY_MS = 60 * 60_000;

type JobDb = Pick<Prisma.TransactionClient, "faceJob" | "familyTreePerson" | "membership" | "familyTree">;

@Injectable()
export class FaceWorkerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(FaceWorkerService.name);
  private timer?: ReturnType<typeof setInterval>;
  private soon?: ReturnType<typeof setTimeout>;
  private running = false;
  private started = false;
  private lastCleanup = 0;
  private readonly rematch = new Set<string>();
  private processor: FaceProcessor | null | undefined;

  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  get faceProcessor(): FaceProcessor | null {
    if (this.processor !== undefined) return this.processor;
    const url = faceServiceUrl();
    if (!url) return (this.processor = null);
    try {
      this.processor = new FaceProcessor(
        this.prisma,
        new HttpFaceDetector(url),
        createImageFetcher(),
        thresholdsFromEnv(),
      );
    } catch (error) {
      this.logger.error(
        `Tắt nhận diện khuôn mặt: ${error instanceof Error ? error.message : String(error)}`,
      );
      this.processor = null;
    }
    return this.processor;
  }

  useProcessor(processor: FaceProcessor | null) {
    this.processor = processor;
  }

  get enabled() {
    return this.faceProcessor !== null;
  }

  onModuleInit() {
    if (!this.enabled) {
      this.logger.log("Nhận diện khuôn mặt đang tắt (chưa đặt FACE_SERVICE_URL)");
      return;
    }
    this.started = true;
    this.timer = setInterval(() => void this.processQueue(), TICK_MS);
    this.timer.unref();
    this.runSoon();
  }

  onModuleDestroy() {
    this.started = false;
    if (this.timer) clearInterval(this.timer);
    if (this.soon) clearTimeout(this.soon);
  }

  private runSoon() {
    if (!this.started || this.soon) return;
    this.soon = setTimeout(() => {
      this.soon = undefined;
      void this.processQueue();
    }, 1_000);
    this.soon.unref();
  }

  async enqueueAsset(asset: FaceAssetFields & { id: string }, db: JobDb = this.prisma) {
    if (!this.enabled) return 0;
    try {
      const treeIds = await faceTreesOf(db, asset);
      for (const treeId of treeIds)
        await db.faceJob.upsert({
          where: { assetId_treeId: { assetId: asset.id, treeId } },
          create: { assetId: asset.id, treeId, nextAttemptAt: new Date() },
          update: { status: "PENDING", attempts: 0, nextAttemptAt: new Date(), lastError: null },
        });
      if (treeIds.length) this.runSoon();
      return treeIds.length;
    } catch (error) {
      this.logger.warn(
        `Không xếp hàng nhận diện cho ảnh ${asset.id}: ${error instanceof Error ? error.message : String(error)}`,
      );
      return 0;
    }
  }

  async forgetAsset(assetId: string, db: Pick<Prisma.TransactionClient, "faceJob" | "faceDetection"> = this.prisma) {
    await db.faceJob.deleteMany({ where: { assetId } });
    await db.faceDetection.deleteMany({ where: { assetId } });
  }

  requestRematch(treeId: string) {
    if (!this.enabled) return;
    this.rematch.add(treeId);
    this.runSoon();
  }

  async processQueue(now = new Date()) {
    const processor = this.faceProcessor;
    if (!processor || this.running) return { done: 0, failed: 0 };
    this.running = true;
    let done = 0;
    let failed = 0;
    try {
      const due = await this.prisma.faceJob.findMany({
        where: { status: "PENDING", nextAttemptAt: { lte: now } },
        orderBy: { nextAttemptAt: "asc" },
        take: BATCH,
      });
      for (const job of due) {
        const claimed = await this.prisma.faceJob.updateMany({
          where: { id: job.id, status: "PENDING", nextAttemptAt: job.nextAttemptAt },
          data: { attempts: { increment: 1 }, nextAttemptAt: new Date(now.getTime() + LEASE_MS) },
        });
        if (!claimed.count) continue;
        const attempt = job.attempts + 1;
        try {
          await processor.processAsset(job.assetId, job.treeId);
          await this.prisma.faceJob.updateMany({
            where: { id: job.id },
            data: { status: "DONE", lastError: null },
          });
          done += 1;
        } catch (error) {
          failed += 1;
          const message = error instanceof Error ? error.message : String(error);
          const giveUp =
            attempt >= FACE_JOB_MAX_ATTEMPTS || (error instanceof FaceServiceError && error.permanent);
          await this.prisma.faceJob.updateMany({
            where: { id: job.id },
            data: {
              lastError: message.slice(0, 1000),
              ...(giveUp
                ? { status: "FAILED" }
                : { nextAttemptAt: new Date(now.getTime() + FACE_JOB_RETRY_DELAYS_MS[attempt - 1]!) }),
            },
          });
          const text = `Nhận diện ảnh ${job.assetId} (gia phả ${job.treeId}) lỗi lần ${attempt}: ${message}`;
          if (giveUp) this.logger.error(`${text}. Bỏ qua ảnh này.`);
          else this.logger.warn(text);
        }
      }
      for (const treeId of [...this.rematch]) {
        this.rematch.delete(treeId);
        await processor.rematchTree(treeId);
      }
      if (now.getTime() - this.lastCleanup >= CLEANUP_EVERY_MS) {
        this.lastCleanup = now.getTime();
        await this.prisma.faceJob.deleteMany({
          where: { status: "DONE", updatedAt: { lt: new Date(now.getTime() - KEEP_DONE_MS) } },
        });
      }
    } catch (error) {
      this.logger.error(
        "Không xử lý được hàng đợi nhận diện",
        error instanceof Error ? error.stack : String(error),
      );
    } finally {
      this.running = false;
    }
    return { done, failed };
  }
}
