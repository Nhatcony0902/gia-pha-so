import { Type } from "class-transformer";
import {
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from "class-validator";
import type {
  AiAssistAction,
  AiAssistField,
  AiExtractFileType,
  ChatAboutKind,
  ChatFileKind,
  ChatImageMimeType,
  EventCategory,
} from "@family-tree/shared-types";
import {
  ASSIST_ACTIONS,
  ASSIST_FIELDS,
  ASSIST_INSTRUCTION_MAX_LENGTH,
  ASSIST_TEXT_MAX_LENGTH,
} from "./assist.js";
import { ABOUT_KINDS } from "./chat-about.js";
import {
  EXTRACT_FILE_MAX_BASE64_LENGTH,
  EXTRACT_FILE_TYPES,
  EXTRACT_HINT_MAX_LENGTH,
} from "./extract.js";
import { EVENT_CATEGORY_LABEL } from "./time-tools.js";
import {
  CHAT_IMAGE_MAX_BASE64_LENGTH,
  CHAT_IMAGE_MIME_TYPES,
} from "./chat-image.js";
import {
  CHAT_FILE_KINDS,
  CHAT_FILE_MAX_BASE64_LENGTH,
  CHAT_FILE_MAX_CHARS,
} from "./chat-file.js";

export const QUESTION_MAX_LENGTH = 500;
export const HISTORY_MAX_TURNS = 6;
export const HISTORY_TEXT_MAX_LENGTH = 2000;
export const CONVERSATION_TITLE_MAX_LENGTH = 100;

const idMessage = { message: "Mã không hợp lệ" };

const imageMessage = { message: "Ảnh gửi kèm không hợp lệ" };

export class ChatImageDto {
  @IsIn(CHAT_IMAGE_MIME_TYPES, {
    message: "Chỉ nhận ảnh JPEG, PNG hoặc WebP",
  })
  mimeType!: ChatImageMimeType;

  @IsString(imageMessage)
  @MinLength(1, imageMessage)
  @MaxLength(CHAT_IMAGE_MAX_BASE64_LENGTH + 4096, {
    message: "Ảnh quá lớn",
  })
  data!: string;
}

const chatFileMessage = { message: "Tệp gửi kèm không hợp lệ" };

export class ChatFileDto {
  @IsIn(CHAT_FILE_KINDS, { message: "Chỉ nhận tệp PDF, Word (.docx) hoặc TXT" })
  kind!: ChatFileKind;

  @IsString(chatFileMessage)
  @MaxLength(1000, chatFileMessage)
  name!: string;

  @IsOptional()
  @IsString(chatFileMessage)
  @MaxLength(CHAT_FILE_MAX_BASE64_LENGTH + 4096, { message: "Tệp quá lớn" })
  data?: string;

  @IsOptional()
  @IsString(chatFileMessage)
  @MaxLength(CHAT_FILE_MAX_CHARS * 4, { message: "Tệp dài quá" })
  text?: string;
}

export class ChatAboutDto {
  @IsIn(ABOUT_KINDS, { message: "Loại đối tượng phải là person hoặc event" })
  kind!: ChatAboutKind;

  @IsString(idMessage)
  @MinLength(1, idMessage)
  @MaxLength(64, idMessage)
  id!: string;
}

export class ChatRequestDto {
  @IsString({ message: "Câu hỏi phải là chữ" })
  @MinLength(1, { message: "Bạn chưa nhập câu hỏi" })
  @MaxLength(QUESTION_MAX_LENGTH, {
    message: `Câu hỏi tối đa ${QUESTION_MAX_LENGTH} ký tự`,
  })
  question!: string;

  @IsOptional()
  @IsString(idMessage)
  @MaxLength(64, idMessage)
  conversationId?: string;

  @IsOptional()
  @IsString(idMessage)
  @MaxLength(64, idMessage)
  retryOf?: string;

  @IsOptional()
  @IsObject(imageMessage)
  @ValidateNested()
  @Type(() => ChatImageDto)
  image?: ChatImageDto;

  @IsOptional()
  @IsObject(chatFileMessage)
  @ValidateNested()
  @Type(() => ChatFileDto)
  file?: ChatFileDto;

  @IsOptional()
  @IsObject({ message: "Đối tượng hỏi về không hợp lệ" })
  @ValidateNested()
  @Type(() => ChatAboutDto)
  about?: ChatAboutDto;
}

export class AssistPersonDto {
  @IsString(idMessage)
  @MinLength(1, idMessage)
  @MaxLength(64, idMessage)
  treeId!: string;

  @IsString(idMessage)
  @MinLength(1, idMessage)
  @MaxLength(64, idMessage)
  personId!: string;
}

export class AssistEventDto {
  @IsString(idMessage)
  @MinLength(1, idMessage)
  @MaxLength(64, idMessage)
  treeId!: string;

  @IsOptional()
  @IsString(idMessage)
  @MaxLength(64, idMessage)
  eventId?: string;

  @IsOptional()
  @IsIn(Object.keys(EVENT_CATEGORY_LABEL), { message: "Phân loại sự kiện không hợp lệ" })
  category?: EventCategory;

  @IsOptional()
  @IsString({ message: "Thời gian bắt đầu không hợp lệ" })
  @MaxLength(32, { message: "Thời gian bắt đầu không hợp lệ" })
  startAt?: string;
}

export class AssistTreeDto {
  @IsString(idMessage)
  @MinLength(1, idMessage)
  @MaxLength(64, idMessage)
  treeId!: string;
}

export class AiAssistDto {
  @IsIn(ASSIST_FIELDS, { message: "Ô này chưa hỗ trợ AI viết giúp" })
  field!: AiAssistField;

  @IsIn(ASSIST_ACTIONS, { message: "Thao tác AI không hợp lệ" })
  action!: AiAssistAction;

  @IsString({ message: "Nội dung phải là chữ" })
  @MaxLength(ASSIST_TEXT_MAX_LENGTH, {
    message: `Nội dung tối đa ${ASSIST_TEXT_MAX_LENGTH} ký tự`,
  })
  text!: string;

  @IsOptional()
  @IsString({ message: "Yêu cầu thêm phải là chữ" })
  @MaxLength(ASSIST_INSTRUCTION_MAX_LENGTH, {
    message: `Yêu cầu thêm tối đa ${ASSIST_INSTRUCTION_MAX_LENGTH} ký tự`,
  })
  instruction?: string;

  @IsOptional()
  @IsObject({ message: "Thông tin trên trang không hợp lệ" })
  context?: Record<string, string>;

  @IsOptional()
  @IsObject({ message: "Hồ sơ không hợp lệ" })
  @ValidateNested()
  @Type(() => AssistPersonDto)
  person?: AssistPersonDto;

  @IsOptional()
  @IsObject({ message: "Gia phả không hợp lệ" })
  @ValidateNested()
  @Type(() => AssistTreeDto)
  tree?: AssistTreeDto;

  @IsOptional()
  @IsObject({ message: "Sự kiện không hợp lệ" })
  @ValidateNested()
  @Type(() => AssistEventDto)
  event?: AssistEventDto;
}

const fileMessage = { message: "File gửi lên không hợp lệ" };

export class ExtractFileDto {
  @IsIn(EXTRACT_FILE_TYPES, { message: "Chỉ nhận ảnh JPEG, PNG, WebP hoặc file PDF" })
  mimeType!: AiExtractFileType;

  @IsString(fileMessage)
  @MinLength(1, fileMessage)
  @MaxLength(EXTRACT_FILE_MAX_BASE64_LENGTH + 4096, { message: "File quá lớn (tối đa 8 MB)" })
  data!: string;

  @IsOptional()
  @IsString(fileMessage)
  @MaxLength(200, fileMessage)
  name?: string;
}

export class AiExtractDto {
  @IsObject(fileMessage)
  @ValidateNested()
  @Type(() => ExtractFileDto)
  file!: ExtractFileDto;

  @IsOptional()
  @IsString({ message: "Gợi ý phải là chữ" })
  @MaxLength(EXTRACT_HINT_MAX_LENGTH, { message: `Gợi ý tối đa ${EXTRACT_HINT_MAX_LENGTH} ký tự` })
  hint?: string;
}

export class AiBranchSummaryDto {
  @IsString(idMessage)
  @MinLength(1, idMessage)
  @MaxLength(64, idMessage)
  personId!: string;

  @IsOptional()
  @IsString({ message: "Yêu cầu thêm phải là chữ" })
  @MaxLength(ASSIST_INSTRUCTION_MAX_LENGTH, {
    message: `Yêu cầu thêm tối đa ${ASSIST_INSTRUCTION_MAX_LENGTH} ký tự`,
  })
  instruction?: string;
}

export class RenameConversationDto {
  @IsString({ message: "Tên cuộc trò chuyện phải là chữ" })
  @MinLength(1, { message: "Bạn chưa nhập tên cuộc trò chuyện" })
  @MaxLength(CONVERSATION_TITLE_MAX_LENGTH, {
    message: `Tên cuộc trò chuyện tối đa ${CONVERSATION_TITLE_MAX_LENGTH} ký tự`,
  })
  title!: string;
}

export class ChatFeedbackDto {
  @IsOptional()
  @IsIn(["up", "down"], { message: "Phản hồi phải là up hoặc down" })
  value!: "up" | "down" | null;
}
