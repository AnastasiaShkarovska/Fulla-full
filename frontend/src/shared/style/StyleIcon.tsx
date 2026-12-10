import type { StyleKey } from "../../api/types";

/**
 * The line icons of the style cards on /account/style (24×24, currentColor): a plain tee,
 * a blazer, jeans, a sneaker, a cap, a flower, a square, an embroidery cross, a star.
 */
const PATHS: Record<StyleKey, string> = {
  basic: "M8 3 4 6l2 4 2-1v12h8V9l2 1 2-4-4-3c-1 2-2.5 3-4 3S9 5 8 3Z",
  classic: "M8 3 4 6v15h16V6l-4-3-4 6-4-6Zm4 6v12M9 15h1.5M13.5 15H15",
  casual: "M7 3h10l1 18h-4l-2-11-2 11H6L7 3Zm0 3h10",
  sport: "M3 17h18v3H3v-3Zm0 0 2-8 4 1 3-4c2 1 3 3 3 5l6 2v4M9 10l1 3m2-4 1 3",
  street: "M4 14c0-5 3.5-8 8-8s8 3 8 8H4Zm-1 0h19v2H5c-1 0-2-1-2-2Zm9-8V4",
  romantic:
    "M12 12c-1-3-4-3-4-1s2 3 4 1Zm0 0c3-1 3-4 1-4s-3 2-1 4Zm0 0c1 3 4 3 4 1s-2-3-4-1Zm0 0c-3 1-3 4-1 4s3-2 1-4Zm0 2v7m0-3 3-2",
  minimal: "M5 5h14v14H5z",
  ethno:
    "M12 3v18M3 12h18M7 7l10 10M17 7 7 17M12 6l2 2-2 2-2-2 2-2Zm0 8 2 2-2 2-2-2 2-2Z",
  evening:
    "m12 3 2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6L3.3 9.3l6.1-.7L12 3Z",
};

export function StyleIcon({
  style,
  className,
}: {
  style: StyleKey;
  className?: string;
}) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={PATHS[style]} />
    </svg>
  );
}
