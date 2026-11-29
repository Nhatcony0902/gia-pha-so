import type {
  BiographyDraftResponse,
  BiographyStyle,
} from "@family-tree/shared-types";
import { apiPost } from "../../lib/api/client";

/** AI viết bản nháp tiểu sử (LMS-015). Không lưu: lưu bằng `updatePerson`. */
export const draftBiography = (
  treeId: string,
  personId: string,
  style: BiographyStyle,
) =>
  apiPost<BiographyDraftResponse>(
    `/trees/${treeId}/persons/${personId}/biography/draft`,
    { style },
  );
