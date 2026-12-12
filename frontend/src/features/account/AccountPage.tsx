import { useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import type { BuyerMe } from "../../api/types";
import { BuyerAvatar } from "../../shared/BuyerAvatar/BuyerAvatar";
import { useAvatarItems } from "../../shared/avatar/useAvatarItems";
import { useBuyerSession } from "../../shared/buyerSession";
import { ConfirmDialog } from "../../shared/ConfirmDialog";
import { errorMessage } from "../../shared/errors";
import { favoritesLimitFor } from "../../shared/favoritesLimit";
import { useDocumentTitle } from "../../shared/documentTitle";
import { useVocativeName } from "../../shared/vocative";
import { ageFromBirthDate, knownBirthDate } from "../../shared/validation";
import { buyerProfileTexts as t } from "../../shared/messages";
import { HangerIcon, PencilIcon } from "../../shared/icons";
import { favoriteList, useProductList } from "../../shared/productLists";
import { useBuyerLogout, type AccountLocationState } from "../buyer-auth/api";
import styles from "./AccountPage.module.css";
import { DeliveryProfileBlock } from "./DeliveryProfileBlock";
import { PlusAccountBlock } from "./PlusAccountBlock";
import { StyleAccountBlock } from "./StyleAccountBlock";
import { ThemeAccountBlock } from "./ThemeAccountBlock";

/**
 * /account: the logged-in buyer's profile (US-03). Reached only through RequireBuyer. The big
 * hedgehog, «Привіт, <імʼя>!» (the email is only under «Особисті дані»), «Вподобане» with «N з 100», and «Вийти»
 * behind a confirmation. After logout the home page opens and the local «Вподобане» is empty.
 */
export function AccountPage() {
  const { buyer } = useBuyerSession();
  const favorites = useProductList(favoriteList);
  const avatar = useAvatarItems();
  const location = useLocation();
  const navigate = useNavigate();
  const logout = useBuyerLogout();
  const [confirming, setConfirming] = useState(false);
  const greetingName = useVocativeName(buyer?.name ?? "");
  const skipped =
    (location.state as AccountLocationState | null)?.skippedFavorites ?? 0;

  useDocumentTitle(t.pageTitle);

  if (buyer === null) return null;

  return (
    <>
      <AccountView
        buyer={buyer}
        greetingName={greetingName}
        favoritesCount={favorites.length}
        skipped={skipped}
        busy={logout.isPending}
        error={logout.isError ? errorMessage(logout.error) : null}
        onLogout={() => setConfirming(true)}
        avatarItems={avatar.items}
        hedgehogName={avatar.hedgehogName}
        delivery={<DeliveryProfileBlock initialBuyerName={buyer.name} />}
        plus={<PlusAccountBlock />}
        style={<StyleAccountBlock />}
        settings={<ThemeAccountBlock />}
      />
      <ConfirmDialog
        open={confirming}
        title={t.logoutConfirmTitle}
        confirmLabel={t.logoutConfirm}
        cancelLabel={t.logoutCancel}
        cancelTone="gold"
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          logout.mutate(undefined, {
            onSuccess: () => void navigate("/", { replace: true }),
          });
        }}
      />
    </>
  );
}

interface AccountViewProps {
  buyer: BuyerMe;
  /** The name in the greeting: the vocative (shared/vocative.ts); the name as is by default. */
  greetingName?: string;
  favoritesCount: number;
  /** Products of the guest «Вподобане» that did not fit after login (0 = no message). */
  skipped: number;
  busy: boolean;
  error: string | null;
  onLogout: () => void;
  /** What the hedgehog wears (ADR-0023); none = the plain hedgehog. */
  avatarItems?: readonly string[];
  /** The hedgehog's name, under the avatar; null = none. */
  hedgehogName?: string | null;
  /** «Дані для доставки», between «Особисті дані» and «Вподобане». */
  delivery?: ReactNode;
  /** FULLA+ and «Фото для примірки» (ADR-0030), under «Дані для доставки». */
  plus?: ReactNode;
  /** «Твій стиль»: the hint and «Налаштувати» (StyleAccountBlock). */
  style?: ReactNode;
  /** «Налаштування»: «Тема сайту» (ThemeAccountBlock), under «Твій стиль». */
  settings?: ReactNode;
}

/** Hook-free markup of /account (rendered by the tests without a DOM). */
export function AccountView({
  buyer,
  greetingName = buyer.name,
  favoritesCount,
  skipped,
  busy,
  error,
  onLogout,
  avatarItems = [],
  hedgehogName = null,
  delivery = null,
  plus = null,
  style = null,
  settings = null,
}: AccountViewProps) {
  // 120, or 220 with FULLA+ (GET /api/buyer/me favoritesLimit).
  const favoritesLimit = favoritesLimitFor(true, buyer.favoritesLimit).limit;
  return (
    <section
      className={`${styles.page} ${styles.accountHome}`}
      aria-labelledby="account-title"
    >
      <div className={`${styles.card} ${styles.accountCard}`}>
        <div className={styles.hero}>
          {/* «Мій кабінет» inside the card, above the avatar: the hanger badge sits on the
              avatar's own box below it, so the title never covers it. */}
          <h1 id="account-title" className={styles.pageHeading}>
            {t.accountHeading}
          </h1>
          {/* The wardrobe link is a badge on the avatar's top-left edge (spikes only, the face
              looks right), so it never covers the face or reaches the title below. */}
          <div className={styles.avatarBox}>
            {/* The whole circle (hedgehog and every worn layer) opens the wardrobe too. A sibling
                of the hanger, not its parent: links never nest, so one click = one navigation. */}
            <Link
              to="/account/hedgehog"
              className={styles.avatarLink}
              aria-label={t.openWardrobe}
            >
              <BuyerAvatar size={140} items={avatarItems} />
            </Link>
            <Link
              to="/account/hedgehog"
              className={styles.wardrobe}
              aria-label={t.wardrobe}
              title={t.wardrobe}
            >
              <HangerIcon className={styles.wardrobeIcon} />
            </Link>
          </div>
          {hedgehogName !== null && (
            <p className={styles.hedgehogName}>{hedgehogName}</p>
          )}
          <h2 className={styles.title}>{t.hello(greetingName)}</h2>
        </div>

        <section
          className={`${styles.favorites} ${styles.personalBlock}`}
          aria-labelledby="account-personal"
        >
          <h2 id="account-personal" className={styles.favoritesTitle}>
            {t.personalTitle}
          </h2>
          {/* The fields right under the title; «Редагувати» beside them on a wide screen,
              under them (full width) on a phone. */}
          <div className={styles.personalBody}>
            <dl className={styles.personal}>
              <div>
                <dt>{t.nameLabel}</dt>
                <dd>{buyer.name}</dd>
              </div>
              {/* Every field is shown; an empty one says «Не вказано», so the buyer sees it
                  can be added. */}
              <PersonalField label={t.emailLabel} value={buyer.email} />
              <PersonalField label={t.phoneShortLabel} value={buyer.phone} />
              <PersonalField
                label={t.ageLabel}
                value={ageText(buyer.birthDate)}
              />
            </dl>
            <Link to="/account/profile" className={styles.edit} title={t.edit}>
              <PencilIcon className={styles.editIcon} />
              <span>{t.edit}</span>
            </Link>
          </div>
        </section>

        {delivery}

        {plus}

        {style}

        {settings}

        {skipped > 0 && (
          <p className={styles.notice} role="status">
            {t.favoritesSkipped(skipped, favoritesLimit)}
          </p>
        )}

        <section
          className={styles.favorites}
          aria-labelledby="account-favorites"
        >
          <h2 id="account-favorites" className={styles.favoritesTitle}>
            {t.favoritesTitle}
          </h2>
          <p className={styles.count}>
            {t.favoritesCount(favoritesCount, favoritesLimit)}
          </p>
          <Link to="/favorites" className={styles.goldLink}>
            {t.toFavorites}
          </Link>
        </section>

        <button
          type="button"
          className={styles.secondary}
          onClick={onLogout}
          disabled={busy}
        >
          {busy ? t.loggingOut : t.logout}
        </button>
        {error !== null && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}

/** One line of «Особисті дані»: the value, or a muted «Не вказано» when there is none. */
function PersonalField({
  label,
  value,
}: {
  label: string;
  value: string | null;
}) {
  return (
    <div>
      <dt>{label}</dt>
      {value === null || value === "" ? (
        <dd className={styles.notSet}>{t.notSet}</dd>
      ) : (
        <dd>{value}</dd>
      )}
    </div>
  );
}

/**
 * «24 роки» from the full date of birth (ADR-0027), or null («Не вказано») when it is missing or
 * not a real date.
 */
function ageText(birthDate: unknown): string | null {
  const date = knownBirthDate(birthDate);
  return date === null ? null : t.age(ageFromBirthDate(date));
}
