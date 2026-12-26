import type { OccasionKey, StyleKey } from "../../api/types";
import { avatarLayers, findItem } from "../../shared/avatar/wardrobe";
import { StyleIcon } from "../../shared/style/StyleIcon";
import styles from "./StylePage.module.css";

/**
 * The pictures of /account/style: the one hedgehog of the hero, dressed by the chosen styles,
 * and the doors of «Куди вдягаєшся?». Decorative: the buttons around them carry the names.
 */

/** What the hedgehog puts on for a style (IDs of shared/avatar/wardrobe). */
const OUTFITS: Record<StyleKey, readonly string[]> = {
  basic: [],
  classic: ["scarf"],
  casual: ["coffee"],
  sport: ["headphones", "fulla-hedgehog-sneakers"],
  street: ["cap", "fulla-hedgehog-sneakers"],
  romantic: ["bow", "heart-glasses"],
  minimal: ["beanie-hat"],
  ethno: ["mushroom-hat"],
  evening: ["crown", "sunglasses"],
};

/** The plain hedgehog in sneakers: the same pose, so every overlay fits it too. */
const SNEAKERS = "fulla-hedgehog-sneakers";

/** The outfit of several styles: a later style takes the place of an earlier one's item. */
export function outfitOf(chosen: readonly StyleKey[]): {
  sneakers: boolean;
  items: string[];
} {
  const worn = chosen.flatMap((key) => OUTFITS[key]);
  return {
    sneakers: worn.includes(SNEAKERS),
    items: worn.filter((id) => id !== SNEAKERS),
  };
}

export function StyleHedgehog({ chosen }: { chosen: readonly StyleKey[] }) {
  const { sneakers, items } = outfitOf(chosen);
  const { body, overlays } = avatarLayers(items);
  return (
    <div className={styles.stage} aria-hidden="true">
      <span className={styles.blob} />
      <span className={styles.hedgehog}>
        <img
          src={(sneakers ? findItem(SNEAKERS)?.src : undefined) ?? body}
          alt=""
          draggable={false}
        />
        {overlays.map(({ item, fit }) => (
          <span key={item.id} className={styles.worn}>
            <img
              src={item.src}
              alt=""
              draggable={false}
              data-item={item.id}
              style={{
                left: `${fit.x}%`,
                top: `${fit.y}%`,
                width: `${fit.scale}%`,
                rotate: `${fit.rotate}deg`,
              }}
            />
          </span>
        ))}
      </span>
    </div>
  );
}

/** The carving of each door, in the 160×200 box of the leaf. */
const DOORS: Record<OccasionKey, string> = {
  // Four panels.
  everyday:
    "M26 92V78a54 54 0 0 1 48-54v68ZM86 92V24a54 54 0 0 1 48 54v14ZM26 134h48v48H26ZM86 134h48v48H86Z",
  // An office window.
  office: "M26 182V78a54 54 0 0 1 108 0v104ZM26 78h108M26 130h108M80 24v158",
  // A heart.
  date: "M80 104C44 80 42 48 62 46c10-1 16 6 18 13 2-7 8-14 18-13 20 2 18 34-18 58ZM26 134h108v48H26Z",
  // A star.
  party:
    "M80 34l10 24 26 2-20 17 6 25-22-13-22 13 6-25-20-17 26-2ZM26 182l54-54 54 54Z",
  // A porthole.
  travel:
    "M80 36a34 34 0 1 1 0 68a34 34 0 1 1 0-68ZM80 48a22 22 0 1 1 0 44a22 22 0 1 1 0-44ZM26 134h108M26 150h108M26 166h108M26 182h108",
};

/** What hangs behind the door: a tee, a blazer (StyleIcon), a dress, a cocktail, a suitcase. */
function Behind({ occasion }: { occasion: OccasionKey }) {
  if (occasion === "everyday")
    return <StyleIcon style="basic" className={styles.behind} />;
  if (occasion === "office")
    return <StyleIcon style="classic" className={styles.behind} />;
  const path = {
    date: "M9 3v4l-2 3 2 3-4 8h14l-4-8 2-3-2-3V3M9 7c2 2 4 2 6 0M9 13h6",
    party: "M5 4h14l-7 9-7-9Zm7 9v7M8 20h8M7.5 7h9",
    travel: "M4 8h16v12H4V8Zm5 0V4h6v4M8 8v12M16 8v12",
  }[occasion];
  return (
    <svg
      className={styles.behind}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={path} />
    </svg>
  );
}

/** A door: closed; ajar under the cursor; open, with the light on, when its button is pressed. */
export function Door({ occasion }: { occasion: OccasionKey }) {
  return (
    <span className={styles.doorway} aria-hidden="true">
      <Behind occasion={occasion} />
      <span className={styles.leaf}>
        <svg viewBox="0 0 160 200" fill="none" strokeLinejoin="round">
          <path d={DOORS[occasion]} stroke="currentColor" strokeWidth="2.5" />
          <circle className={styles.knob} cx="147" cy="112" r="5" />
        </svg>
      </span>
    </span>
  );
}
