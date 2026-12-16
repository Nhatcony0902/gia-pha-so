import "reflect-metadata";
import "dotenv/config";
import { ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module.js";
import cookieParser from "cookie-parser";
import { json, type NextFunction, type Request, type Response } from "express";
import { CHAT_BODY_LIMIT } from "./modules/ai/chat-image.js";
import { EXTRACT_BODY_LIMIT } from "./modules/ai/extract.js";
import { ApiExceptionFilter } from "./common/http-exception.filter.js";

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix("api");
  app.enableCors({
    origin: process.env.WEB_ORIGIN ?? "http://localhost:5173",
    credentials: true,
  });
  app.use(cookieParser());
  const chatJsonParser = json({ limit: CHAT_BODY_LIMIT });
  app.use(
    "/api/trees/:treeId/chat",
    function chatBodyParser(req: Request, res: Response, next: NextFunction) {
      chatJsonParser(req, res, next);
    },
  );
  const extractJsonParser = json({ limit: EXTRACT_BODY_LIMIT });
  app.use(
    "/api/trees/:treeId/ai/extract",
    function extractBodyParser(req: Request, res: Response, next: NextFunction) {
      extractJsonParser(req, res, next);
    },
  );
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.useGlobalFilters(new ApiExceptionFilter());

  const port = Number(process.env.API_PORT ?? 3000);
  await app.listen(port);
  console.log(`Family Tree API running at http://localhost:${port}/api`);
}

void bootstrap();
