import avatarPng from "../../assets/avatar/hedgehog-avatar.png";
import { buyerProfileTexts as t } from "../messages.uk";
import styles from "./BuyerAvatar.module.css";

interface BuyerAvatarProps {
  /** Diameter in px: ≈ 32 in the header, 120–160 on /account. */
  size: number;
  /** Decorative next to a text that already names the buyer (the header link has its label). */
  decorative?: boolean;
}

/**
 * The buyer's avatar: the hedgehog (PNG, 512×512, transparent) on a round beige background.
 */
export function BuyerAvatar({ size, decorative = false }: BuyerAvatarProps) {
  return (
    <span className={styles.avatar} style={{ width: size, height: size }}>
      <img
        className={styles.image}
        src={avatarPng}
        width={size}
        height={size}
        alt={decorative ? "" : t.avatarAlt}
        decoding="async"
      />
    </span>
  );
}
