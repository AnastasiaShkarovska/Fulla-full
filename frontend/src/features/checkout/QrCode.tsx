import { create } from "qrcode";

/** The QR code's dark squares as one SVG path, and the side in modules (quiet zone included). */
export function qrPath(text: string): { size: number; d: string } {
  const { modules } = create(text, { errorCorrectionLevel: "M" });
  const quiet = 2;
  let d = "";
  for (let row = 0; row < modules.size; row += 1) {
    for (let col = 0; col < modules.size; col += 1) {
      if (modules.data[row * modules.size + col] === 1) {
        d += `M${col + quiet} ${row + quiet}h1v1h-1z`;
      }
    }
  }
  return { size: modules.size + 2 * quiet, d };
}

/**
 * A QR code drawn on the client (the `qrcode` library, no outside service) as an SVG: dark
 * squares on a white plate in every theme, so every camera reads it. Named by `label`.
 */
export function QrCode({
  text,
  label,
  className,
}: {
  text: string;
  label: string;
  className?: string;
}) {
  const { size, d } = qrPath(text);
  return (
    <svg
      className={className}
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
      data-qr-text={text}
    >
      <rect width={size} height={size} fill="var(--color-fixed-white)" />
      <path d={d} fill="var(--color-fixed-black)" />
    </svg>
  );
}
