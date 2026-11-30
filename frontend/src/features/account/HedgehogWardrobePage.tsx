import { useState } from "react";
import { Link } from "react-router";
import { BuyerAvatar } from "../../shared/BuyerAvatar/BuyerAvatar";
import { useAvatarItems } from "../../shared/avatar/useAvatarItems";
import {
  itemName,
  removedMessage,
  toggle,
  WARDROBE,
} from "../../shared/avatar/wardrobe";
import { useDocumentTitle } from "../../shared/documentTitle";
import {
  buyerProfileTexts as t,
  wardrobeTexts as w,
} from "../../shared/messages.uk";
import styles from "./HedgehogWardrobePage.module.css";

/**
 * /account/hedgehog: «Гардероб їжачка» (ADR-0023). The big hedgehog with everything it wears and
 * the item cards: a click puts an item on, another takes it off; «Зняти все». One item per slot;
 * a hoodie and the hat do not combine (the other one comes off, said in aria-live). Saved on the
 * server (PUT /api/me/avatar), so the header and /account show the same hedgehog. Reached only
 * through RequireBuyer, like /account.
 */
export function HedgehogWardrobePage() {
  useDocumentTitle(t.wardrobePageTitle);
  const { items, update, saveFailed } = useAvatarItems();
  const [message, setMessage] = useState("");

  return (
    <HedgehogWardrobeView
      items={items}
      message={message}
      saveFailed={saveFailed}
      onToggle={(id) => {
        // From the newest set, so a second fast click builds on the first one.
        update((current) => {
          const result = toggle(current, id);
          setMessage(removedMessage(result.removed) ?? "");
          return result.items;
        });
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
  /** The aria-live line («Шапку знято: …»); empty = nothing to say. */
  message?: string;
  saveFailed?: boolean;
  onToggle?: (id: string) => void;
  onTakeOffAll?: () => void;
}

/** Hook-free markup (rendered by the tests without a DOM). */
export function HedgehogWardrobeView({
  items,
  message = "",
  saveFailed = false,
  onToggle = () => undefined,
  onTakeOffAll = () => undefined,
}: HedgehogWardrobeViewProps) {
  return (
    <section className={styles.page} aria-labelledby="wardrobe-title">
      <div className={styles.card}>
        <h1 id="wardrobe-title" className={styles.title}>
          {t.wardrobeTitle}
        </h1>
        <div className={styles.layout}>
          <div className={styles.stage}>
            <BuyerAvatar size={220} items={items} />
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
                          src={item.src}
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
            <button
              type="button"
              className={styles.takeOffAll}
              onClick={onTakeOffAll}
              disabled={items.length === 0}
            >
              {w.takeOffAll}
            </button>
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
