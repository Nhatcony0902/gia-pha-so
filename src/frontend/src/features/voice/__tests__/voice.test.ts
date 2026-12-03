import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { appendSpoken, recognitionCtor, transcriptOf, voiceErrorMessage } from "../voice";

const result = (transcript: string, isFinal: boolean) => ({ isFinal, 0: { transcript } });

describe("nói thay vì gõ", () => {
  it("nhận ra trình duyệt có hỗ trợ (cả bản có tiền tố webkit) hay không", () => {
    class Fake {}
    assert.equal(recognitionCtor({ webkitSpeechRecognition: Fake }), Fake);
    assert.equal(recognitionCtor({ SpeechRecognition: Fake }), Fake);
    assert.equal(recognitionCtor({}), null);
    assert.equal(recognitionCtor(undefined), null);
  });

  it("tách phần đã chắc chắn và phần đang nghe", () => {
    assert.deepEqual(
      transcriptOf({ results: [result("ông nội tôi ", true), result("có mấy", false)] }),
      { final: "ông nội tôi", interim: "có mấy" },
    );
  });

  it("ghép vào chữ đang có trong ô, cách một khoảng trắng, không quá giới hạn", () => {
    assert.equal(appendSpoken("", "  ông nội tôi là ai ", 500), "ông nội tôi là ai");
    assert.equal(appendSpoken("Cho mình hỏi:  ", "ông nội là ai", 500), "Cho mình hỏi: ông nội là ai");
    assert.equal(appendSpoken("abc", "", 500), "abc");
    assert.equal(appendSpoken("abc", "defgh", 6), "abc de");
  });

  it("báo lỗi dễ hiểu; tự dừng thì không báo", () => {
    assert.equal(voiceErrorMessage("aborted"), null);
    assert.match(voiceErrorMessage("not-allowed")!, /chặn micro/);
    assert.match(voiceErrorMessage("no-speech")!, /Không nghe thấy/);
    assert.match(voiceErrorMessage("lạ")!, /Không nhận dạng được/);
  });
});
