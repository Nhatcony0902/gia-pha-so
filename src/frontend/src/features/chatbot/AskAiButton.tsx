import type { ChatAbout } from "@family-tree/shared-types";
import { Sparkles } from "lucide-react";
import { Link } from "react-router-dom";
import { useNotifications } from "../../app/providers/NotificationProvider";
import { compactSecondaryButtonClass } from "../../lib/ui-classes";
import { chatPathAbout } from "./about";
import { useChatSession } from "./ChatSession";
import { usePublicView } from "../family-tree/usePublicView";

/**
 * Nút "Hỏi AI" trên trang của một người hay một sự kiện: mở bong bóng chat với cuộc trò chuyện mới
 * về đối tượng đó (câu hỏi gợi ý về nó, hiểu "người này", "sự kiện này" là nó). Không có phiên chat
 * (ngoài gia phả) thì mở trang Hỏi đáp AI.
 */
export function AskAiButton({
  treeId,
  about,
  subject,
  className = compactSecondaryButtonClass,
}: {
  treeId: string;
  about: ChatAbout;
  /** Tên người hoặc sự kiện, cho chú thích của nút. */
  subject: string;
  className?: string;
}) {
  const session = useChatSession();
  const notice = useNotifications();
  // Người ngoài xem gia phả công khai không dùng được Hỏi đáp AI.
  const publicView = usePublicView(treeId);
  const title = `Hỏi trợ lý AI về ${subject}`;
  if (publicView !== false) return null;
  if (!session || session.treeId !== treeId)
    return (
      <Link to={chatPathAbout(treeId, about)} className={`${className} no-underline`} title={title}>
        <Sparkles size={15} /> Hỏi AI
      </Link>
    );
  return (
    <button
      type="button"
      className={className}
      title={title}
      onClick={() => {
        if (!session.askAbout(about))
          notice.toast("Trợ lý đang trả lời câu trước. Đợi xong rồi bấm Hỏi AI lại nhé.", "info");
        session.setPanelOpen(true);
      }}
    >
      <Sparkles size={15} /> Hỏi AI
    </button>
  );
}
