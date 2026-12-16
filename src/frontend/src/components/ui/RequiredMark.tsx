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
