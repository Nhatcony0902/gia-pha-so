/** Dấu * đỏ sau nhãn của trường bắt buộc. Trình đọc màn hình đọc là "bắt buộc". */
export function RequiredMark() {
  return (
    <>
      <span aria-hidden="true" className="ml-0.5 text-[#c0392b]">
        *
      </span>
      <span className="sr-only">(bắt buộc)</span>
    </>
  );
}
