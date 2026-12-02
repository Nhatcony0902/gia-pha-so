import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isAiEnabled, PRIVACY_RULES, snapshotForAi } from "./ai-privacy.js";
import { systemInstruction } from "./agent.js";
import { personDocument } from "./content-search.js";
import { FamilyGraph } from "./family-graph.js";
import { makePerson, P, sampleSnapshot, TODAY, TREE_ID } from "./testing/sample-tree.js";
import { findPerson } from "./tools.js";
import type { TreeSnapshot } from "./tree-snapshot.js";

/** Cây mẫu, thêm chi tiết riêng cho người còn sống (anh Hùng) để kiểm phần bị ẩn. */
const snapshot: TreeSnapshot = {
  ...structuredClone(sampleSnapshot),
  persons: [
    ...structuredClone(sampleSnapshot.persons).filter((p) => p.id !== P.hung),
    makePerson(P.hung, "Lê Đình Hùng", "MALE", {
      birthDate: { year: 1980, month: 3, day: 12 },
      occupation: "Bác sĩ",
      biography: "Anh Hùng làm việc ở bệnh viện tỉnh.",
      birthPlace: "Hà Nội",
      title: "Trưởng khoa",
      phone: "0912345678",
      email: "hung@example.com",
      address: "12 Phố Huế",
      notes: "Hay về quê dịp giỗ tổ",
      hometown: "Làng An Phú",
    }),
  ],
};
const hung = snapshot.persons.find((p) => p.id === P.hung)!;
const khang = snapshot.persons.find((p) => p.id === P.khang)!;
const hidden = () => snapshotForAi(snapshot, { aiShareLivingDetails: false }, null);

describe("snapshotForAi (LMS-023)", () => {
  it("chưa có thời điểm đồng ý (null hoặc thiếu cột) là chưa bật", () => {
    assert.equal(isAiEnabled({ aiEnabledAt: null }), false);
    assert.equal(isAiEnabled({} as never), false);
    assert.equal(isAiEnabled({ aiEnabledAt: new Date() }), true);
  });

  it("mặc định ẩn nghề nghiệp, liên hệ, tiểu sử và rút ngày sinh về năm của người còn sống", () => {
    const person = hidden().persons.find((p) => p.id === P.hung)!;
    assert.equal(person.detailsHidden, true);
    for (const key of [
      "occupation",
      "biography",
      "birthPlace",
      "title",
      "phone",
      "email",
      "address",
      "notes",
    ] as const)
      assert.equal(person[key], null, key);
    assert.deepEqual(person.birthDate, { year: 1980, month: null, day: null });
    // tên, quê quán, quan hệ vẫn giữ để trả lời câu hỏi quan hệ, thống kê
    assert.equal(person.fullName, hung.fullName);
    assert.equal(person.hometown, "Làng An Phú");
    assert.equal(hidden().relationships.length, snapshot.relationships.length);
    // không sửa ảnh chụp gốc
    assert.equal(hung.occupation, "Bác sĩ");
    assert.equal(hung.detailsHidden, undefined);
  });

  it("trường tùy chọn ảnh chụp không tải thì không thêm vào", () => {
    const person = hidden().persons.find((p) => p.id === P.phuc)!;
    assert.equal("phone" in person, false);
  });

  it("người đã mất và chính người đang hỏi giữ nguyên", () => {
    const redacted = snapshotForAi(snapshot, { aiShareLivingDetails: false }, P.hung);
    assert.deepEqual(redacted.persons.find((p) => p.id === P.khang), khang);
    assert.deepEqual(redacted.persons.find((p) => p.id === P.hung), hung);
  });

  it("trưởng họ chọn chia sẻ chi tiết thì gửi nguyên ảnh chụp", () => {
    assert.equal(snapshotForAi(snapshot, { aiShareLivingDetails: true }, null), snapshot);
  });

  it("tool, văn bản embedding và system prompt chỉ thấy bản đã ẩn", () => {
    const graph = new FamilyGraph(
      hidden(),
      { treeId: TREE_ID, userId: "u", mePersonId: P.minh },
      TODAY,
    );
    const person = graph.person(P.hung);
    const document = personDocument(person) ?? "";
    assert.ok(!document.includes("Bác sĩ"));
    assert.ok(!document.includes("bệnh viện"));
    assert.equal(graph.summary(person).detailsHidden, true);
    const found = findPerson(graph, { name: "Lê Đình Hùng" }) as unknown as {
      matches: Array<Record<string, unknown>>;
    };
    assert.ok(!JSON.stringify(found).includes("Bác sĩ"));
    assert.ok(systemInstruction(graph, TODAY).includes(PRIVACY_RULES.trim()));
    // Chia sẻ đủ chi tiết thì không cần luật riêng tư trong prompt.
    const full = new FamilyGraph(snapshot, { treeId: TREE_ID, userId: "u", mePersonId: null }, TODAY);
    assert.ok(!systemInstruction(full, TODAY).includes(PRIVACY_RULES.trim()));
  });
});
