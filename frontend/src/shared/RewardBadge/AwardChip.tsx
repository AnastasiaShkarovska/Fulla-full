import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from "react";
import {
  CrownIcon,
  HeartIcon,
  MedalIcon,
  MessageIcon,
  ReturnIcon,
  TruckIcon,
} from "../icons";
import { rewardsTexts as t } from "../messages";
import { stop, useNoDragStart } from "../ProductCard/parts";
import {
  BrandAwardsContext,
  brandAwards,
  useRewards,
  type AwardKind,
} from "../rewards";
import styles from "./AwardChip.module.css";

/**
 * Brand awards (ADR-0037) as small chips: an icon and a word, and a hint that says what the
 * award is for — under the cursor, on keyboard focus, and on a tap (phones have no hover). The
 * same chip on the brand page, the brand tiles of the catalogue and the product cards.
 */

const ICONS: Record<AwardKind, ReactNode> = {
  BRAND_OF_WEEK: <CrownIcon />,
  GOLD: <MedalIcon />,
  SILVER: <MedalIcon />,
  BUYERS_FAVORITE: <HeartIcon />,
  FAST_SHIPPING: <TruckIcon />,
  FAST_REPLIES: <MessageIcon />,
  FEW_RETURNS: <ReturnIcon />,
};

/** The award's full name: «Бренд тижня», «Золотий бренд», «Швидка відправка» … */
export function awardLabel(kind: AwardKind): string {
  if (kind === "BRAND_OF_WEEK") return t.brandOfWeek;
  if (kind === "GOLD" || kind === "SILVER") return t.tierBadge[kind];
  return t.badges[kind];
}

/** The word of a small chip (product cards): shorter where the full name is long. */
export function awardShortLabel(kind: AwardKind): string {
  if (kind === "BRAND_OF_WEEK") return t.brandOfWeek;
  if (kind === "GOLD" || kind === "SILVER") return t.tierBadge[kind];
  return t.badgesShort[kind];
}

/** What the award is for: the hint of its chip. */
export function awardHint(kind: AwardKind): string {
  if (kind === "BRAND_OF_WEEK") return t.brandOfWeekHint;
  if (kind === "GOLD" || kind === "SILVER") return t.tierHints[kind];
  return t.badgeHints[kind];
}

/**
 * Given once by the layout: GET /api/rewards turned into every brand's awards, for the chips
 * of every page (BrandAwardsContext).
 */
export function AwardsProvider({ children }: { children: ReactNode }) {
  const rewards = useRewards();
  const value = useMemo(() => brandAwards(rewards.data), [rewards.data]);
  return (
    <BrandAwardsContext.Provider value={value}>
      {children}
    </BrandAwardsContext.Provider>
  );
}

/** One award with its hint; `size` "sm" on product cards (the short word), "md" elsewhere. */
export function AwardChip({
  kind,
  size = "md",
}: {
  kind: AwardKind;
  size?: "sm" | "md";
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  // On the swipe card: pressing the chip never starts a swipe.
  useNoDragStart(ref, kind);
  // A tap elsewhere closes the hint.
  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!ref.current?.parentElement?.contains(event.target as Node))
        setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);
  return (
    <AwardChipView
      kind={kind}
      size={size}
      open={open}
      onToggle={() => setOpen((value) => !value)}
      onClose={() => setOpen(false)}
      buttonRef={ref}
    />
  );
}

/** Hook-light markup of a chip (rendered by the tests in node). */
export function AwardChipView({
  kind,
  size = "md",
  open = false,
  onToggle = () => {},
  onClose = () => {},
  buttonRef,
}: {
  kind: AwardKind;
  size?: "sm" | "md";
  open?: boolean;
  onToggle?: () => void;
  onClose?: () => void;
  buttonRef?: Ref<HTMLButtonElement>;
}) {
  const hintId = useId();
  const label = awardLabel(kind);
  const word = size === "sm" ? awardShortLabel(kind) : label;
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "Escape" && open) {
      event.stopPropagation();
      onClose();
    }
  };
  return (
    <span
      className={styles.chip}
      data-kind={kind}
      data-size={size}
      data-open={open ? "" : undefined}
      data-no-swipe=""
    >
      <button
        ref={buttonRef}
        type="button"
        className={styles.button}
        aria-label={t.infoLabel(label)}
        aria-describedby={hintId}
        data-award={kind}
        onPointerDown={stop}
        onKeyDown={onKeyDown}
        onBlur={onClose}
        onClick={(event) => {
          // Never opens the card it sits on, never flips it, never follows a link around it.
          event.preventDefault();
          event.stopPropagation();
          onToggle();
        }}
      >
        <span className={styles.icon} aria-hidden="true">
          {ICONS[kind]}
        </span>
        <span className={styles.word}>{word}</span>
      </button>
      <span id={hintId} role="tooltip" className={styles.hint}>
        <strong>{label}</strong> {awardHint(kind)}
      </span>
    </span>
  );
}

/** A brand's awards in a row (the brand page, a brand tile): nothing without any. */
export function AwardRow({
  kinds,
  className,
}: {
  kinds: readonly AwardKind[];
  className?: string;
}) {
  if (kinds.length === 0) return null;
  return (
    <ul
      className={
        className === undefined ? styles.row : `${styles.row} ${className}`
      }
      aria-label={t.brandBadgesLabel}
    >
      {kinds.map((kind) => (
        <li key={kind}>
          <AwardChip kind={kind} />
        </li>
      ))}
    </ul>
  );
}
