import { useState } from "react";
import { Link } from "react-router";
import { BuyerAvatar } from "../../shared/BuyerAvatar/BuyerAvatar";
import { useAvatarItems } from "../../shared/avatar/useAvatarItems";
import { itemName, toggle, WARDROBE } from "../../shared/avatar/wardrobe";
import { useDocumentTitle } from "../../shared/documentTitle";
import { toGenitiveUk } from "../../shared/genitiveUk";
import { APP_LANGUAGE } from "../../shared/locale";
import {
  buyerProfileTexts as t,
  wardrobeTexts as w,
} from "../../shared/messages";
import { HedgehogNameField } from "./HedgehogNameField";
import styles from "./HedgehogWardrobePage.module.css";

/**
 * /account/hedgehog: «Гардероб їжачка» (ADR-0023). The big hedgehog with everything it wears and
 * the item cards: a click puts an item on, another takes it off; «Зняти все». One item per slot
 * (a crown replaces the bow); the glasses go with any hat. Saved on the
 * server (PUT /api/me/avatar), so the header and /account show the same hedgehog. Reached only
 * through RequireBuyer, like /account.
 */
export function HedgehogWardrobePage() {
  useDocumentTitle(t.wardrobePageTitle);
  const { items, update, saveFailed, hedgehogName, rename } = useAvatarItems();
  const [message, setMessage] = useState("");

  return (
    <HedgehogWardrobeView
      items={items}
      message={message}
      saveFailed={saveFailed}
      hedgehogName={hedgehogName}
      onRename={rename}
      onToggle={(id) => {
        // From the newest set, so a second fast click builds on the first one.
        update((current) => toggle(current, id));
        setMessage("");
      }}
      onTakeOffAll={() => {
        update(() => []);
        setMessage(w.allTakenOff);
      }}
    />
  );
}

interface HedgehogWardrobeViewProps {
  items: readonly string[];
  /** The aria-live line («Усе знято»); empty = nothing to say. */
  message?: string;
  saveFailed?: boolean;
  onToggle?: (id: string) => void;
  onTakeOffAll?: () => void;
  /** The hedgehog's name; null = none. */
  hedgehogName?: string | null;
  onRename?: (name: string | null) => Promise<void>;
}

/** The id of the «Зняти все» hint (aria-describedby). */
const TAKE_OFF_ALL_HINT = "take-off-all-hint";

/** Hook-free markup (rendered by the tests without a DOM). */
export function HedgehogWardrobeView({
  items,
  message = "",
  saveFailed = false,
  onToggle = () => undefined,
  onTakeOffAll = () => undefined,
  hedgehogName = null,
  onRename = () => Promise.resolve(),
}: HedgehogWardrobeViewProps) {
  const nothingWorn = items.length === 0;
  return (
    <section className={styles.page} aria-labelledby="wardrobe-title">
      <div className={styles.card}>
        {/* «Гардероб» and, with a name, a small grey line under it with the name in the
            genitive, so the two read together: «Гардероб Шопоголіка». Without a name only
            «Гардероб». Everywhere else the name stays as the buyer typed it. */}
        <h1 id="wardrobe-title" className={styles.title}>
          <span className={styles.titleWord}>{w.titleWord}</span>
          {hedgehogName !== null && (
            <>
              {" "}
              <span className={styles.titleOf}>
                {APP_LANGUAGE === "EN"
                  ? hedgehogName
                  : toGenitiveUk(hedgehogName)}
              </span>
            </>
          )}
        </h1>
        <div className={styles.layout}>
          <div className={styles.stage}>
            <BuyerAvatar size={220} items={items} />
            <HedgehogNameField name={hedgehogName} onSave={onRename} />
          </div>
          <section className={styles.wardrobe} aria-labelledby="wardrobe-items">
            <h2 id="wardrobe-items" className={styles.itemsTitle}>
              {w.itemsTitle}
            </h2>
            <ul className={styles.grid}>
              {WARDROBE.map((item) => {
                const worn = items.includes(item.id);
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      className={styles.item}
                      aria-pressed={worn}
                      data-item={item.id}
                      onClick={() => onToggle(item.id)}
                    >
                      <span className={styles.thumb}>
                        <img
                          src={item.thumb ?? item.src}
                          alt=""
                          width={96}
                          height={96}
                          decoding="async"
                        />
                      </span>
                      <span className={styles.name}>{itemName(item.id)}</span>
                      {/* Price: the model has room for it (priceUah); all free for now. */}
                      <span className={styles.state}>{worn ? w.worn : ""}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {/* Nothing worn: the button is off but stays focusable (aria-disabled, not disabled),
                so its hint shows on hover and keyboard focus; on a phone it is a line under it. */}
            <div className={styles.takeOffAllWrap}>
              <button
                type="button"
                className={styles.takeOffAll}
                aria-disabled={nothingWorn ? true : undefined}
                aria-describedby={nothingWorn ? TAKE_OFF_ALL_HINT : undefined}
                onClick={nothingWorn ? undefined : onTakeOffAll}
              >
                {w.takeOffAll}
              </button>
              {nothingWorn && (
                <span id={TAKE_OFF_ALL_HINT} className={styles.takeOffAllHint}>
                  <span className={styles.takeOffAllHintText}>
                    {w.takeOffAllNothingWorn}
                  </span>
                </span>
              )}
            </div>
          </section>
        </div>
        {/* Always in the page, so a new line is announced. */}
        <p className={styles.message} role="status" aria-live="polite">
          {message}
        </p>
        {saveFailed && (
          <p className={styles.error} role="alert">
            {w.saveFailed}
          </p>
        )}
        <Link to="/account" className={styles.back}>
          {t.backToAccount}
        </Link>
      </div>
    </section>
  );
}
