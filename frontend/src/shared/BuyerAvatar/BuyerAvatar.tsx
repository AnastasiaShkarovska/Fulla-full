import { avatarAlt, avatarLayers } from "../avatar/wardrobe";
import styles from "./BuyerAvatar.module.css";

interface BuyerAvatarProps {
  /** Diameter in px: ≈ 32 in the header, 120–180 on /account and in the wardrobe. */
  size: number;
  /** Decorative next to a text that already names the buyer (the header link has its label). */
  decorative?: boolean;
  /** IDs of the worn items (shared/avatar/wardrobe.ts, ADR-0023); none = the plain hedgehog. */
  items?: readonly string[];
}

/**
 * The buyer's avatar: the hedgehog (PNG, 512×512, transparent) on a round beige background,
 * with the worn items. A costume replaces the hedgehog's picture; overlays (hat, scarf) are
 * drawn over it at the place the catalogue gives in % of the canvas, so any size works. The
 * alt says what is worn; the overlays themselves are decorative.
 */
export function BuyerAvatar({
  size,
  decorative = false,
  items = [],
}: BuyerAvatarProps) {
  const { body, overlays } = avatarLayers(items);
  return (
    <span className={styles.avatar} style={{ width: size, height: size }}>
      <img
        className={styles.image}
        src={body}
        width={size}
        height={size}
        alt={decorative ? "" : avatarAlt(items)}
        decoding="async"
      />
      {overlays.map(({ item, frame }) => (
        <img
          key={item.id}
          className={styles.overlay}
          src={item.src}
          alt=""
          data-item={item.id}
          decoding="async"
          style={{
            left: `${frame.left}%`,
            top: `${frame.top}%`,
            width: `${frame.width}%`,
            transform:
              frame.rotate === 0 ? undefined : `rotate(${frame.rotate}deg)`,
          }}
        />
      ))}
    </span>
  );
}
