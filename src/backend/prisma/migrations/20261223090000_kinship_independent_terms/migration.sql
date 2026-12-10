-- Từ xưng hô thành độc lập: trước đây "bố chồng", "bố vợ", "bố dượng" (và các từ của mẹ) tự ghép
-- theo từ của Bố / Mẹ khi bộ không tự đặt. Nay không ghép nữa, nên ghi hẳn các từ đó vào bộ tự tạo
-- đã đổi Bố / Mẹ, để bộ hiện đúng như trước. Chỉ ghi khi bộ chưa tự đặt từ đó và từ ghép không
-- quá 30 ký tự (giới hạn của một từ gọi).

UPDATE "KinshipRule"
SET "overrides" = "overrides" || jsonb_build_object('HUSBAND_FATHER', ("overrides"->>'FATHER') || ' chồng')
WHERE "overrides" ? 'FATHER' AND NOT "overrides" ? 'HUSBAND_FATHER'
  AND char_length(("overrides"->>'FATHER') || ' chồng') <= 30;

UPDATE "KinshipRule"
SET "overrides" = "overrides" || jsonb_build_object('WIFE_FATHER', ("overrides"->>'FATHER') || ' vợ')
WHERE "overrides" ? 'FATHER' AND NOT "overrides" ? 'WIFE_FATHER'
  AND char_length(("overrides"->>'FATHER') || ' vợ') <= 30;

UPDATE "KinshipRule"
SET "overrides" = "overrides" || jsonb_build_object('STEPFATHER', ("overrides"->>'FATHER') || ' dượng')
WHERE "overrides" ? 'FATHER' AND NOT "overrides" ? 'STEPFATHER'
  AND char_length(("overrides"->>'FATHER') || ' dượng') <= 30;

UPDATE "KinshipRule"
SET "overrides" = "overrides" || jsonb_build_object('HUSBAND_MOTHER', ("overrides"->>'MOTHER') || ' chồng')
WHERE "overrides" ? 'MOTHER' AND NOT "overrides" ? 'HUSBAND_MOTHER'
  AND char_length(("overrides"->>'MOTHER') || ' chồng') <= 30;

UPDATE "KinshipRule"
SET "overrides" = "overrides" || jsonb_build_object('WIFE_MOTHER', ("overrides"->>'MOTHER') || ' vợ')
WHERE "overrides" ? 'MOTHER' AND NOT "overrides" ? 'WIFE_MOTHER'
  AND char_length(("overrides"->>'MOTHER') || ' vợ') <= 30;

UPDATE "KinshipRule"
SET "overrides" = "overrides" || jsonb_build_object('STEPMOTHER', ("overrides"->>'MOTHER') || ' kế')
WHERE "overrides" ? 'MOTHER' AND NOT "overrides" ? 'STEPMOTHER'
  AND char_length(("overrides"->>'MOTHER') || ' kế') <= 30;
