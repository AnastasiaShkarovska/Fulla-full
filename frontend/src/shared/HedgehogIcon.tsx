import hedgehogPng from "../assets/brand/fulla-hedgehog-icon.png";

/**
 * The FULLA hedgehog (256×256 PNG), decorative: the link around it carries the name. The one
 * image of the buyer's thin header bar (BuyerHeader) and of the brand cabinet's bar (Layout).
 */
export function HedgehogIcon({ className }: { className?: string }) {
  return (
    <img
      className={className}
      src={hedgehogPng}
      width={256}
      height={256}
      alt=""
      decoding="async"
    />
  );
}
