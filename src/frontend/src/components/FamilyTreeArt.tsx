const NODES: Array<[number, number, number]> = [
  [210, 34, 9],
  [140, 92, 7],
  [280, 92, 7],
  [95, 150, 6],
  [185, 150, 6],
  [245, 150, 6],
  [325, 150, 6],
  [70, 200, 4.5],
  [120, 200, 4.5],
  [215, 200, 4.5],
  [300, 200, 4.5],
  [350, 200, 4.5],
];
const LINKS: Array<[number, number]> = [
  [0, 1],
  [0, 2],
  [1, 3],
  [1, 4],
  [2, 5],
  [2, 6],
  [3, 7],
  [3, 8],
  [5, 9],
  [6, 10],
  [6, 11],
];

/**
 * Hình trang trí: một cây gia phả cách điệu (tổ tiên ở trên, con cháu tỏa xuống).
 * tone "light" cho nền sáng (nét nâu mờ, nút kem); "dark" cho nền xanh đậm (nét và viền vàng rõ hơn,
 * nút cùng màu nền để không bị lẫn thành chấm xám).
 */
export function FamilyTreeArt({
  className = "",
  tone = "light",
}: {
  className?: string;
  tone?: "light" | "dark";
}) {
  const dark = tone === "dark";
  return (
    <svg
      viewBox="0 0 400 230"
      className={`pointer-events-none ${dark ? "text-accent" : "text-accent-deep"} ${className}`}
      aria-hidden
    >
      {LINKS.map(([from, to]) => {
        const [x1, y1] = NODES[from]!;
        const [x2, y2] = NODES[to]!;
        const mid = (y1 + y2) / 2;
        return (
          <path
            key={`${from}-${to}`}
            d={`M${x1} ${y1} C${x1} ${mid}, ${x2} ${mid}, ${x2} ${y2}`}
            fill="none"
            stroke="currentColor"
            strokeOpacity={dark ? 0.55 : 0.22}
            strokeWidth={dark ? 1.4 : 1.5}
          />
        );
      })}
      {NODES.map(([x, y, r], index) => (
        <circle
          key={index}
          cx={x}
          cy={y}
          r={r}
          fill={index === 0 ? "#d7a95d" : "#fffaf0"}
          style={dark && index !== 0 ? { fill: "var(--color-ink)" } : undefined}
          stroke="currentColor"
          strokeOpacity={dark ? 0.85 : 0.4}
          strokeWidth={dark ? 1.4 : 1.5}
        />
      ))}
    </svg>
  );
}
