import { useState, type ReactNode } from "react";
import type { BuyerMe } from "../../api/types";
import type { AccountEdit } from "../../shared/accountTabs";
import { PencilIcon } from "../../shared/icons";
import { buyerProfileTexts as t } from "../../shared/messages";
import { ageFromBirthDate, knownBirthDate } from "../../shared/validation";
import { DeliveryProfileBlock } from "./DeliveryProfileBlock";
import { MeasurementsAccountBlock } from "./MeasurementsAccountBlock";
import { PlusAccountBlock } from "./PlusAccountBlock";
import { PasswordForm, PersonalDataForm } from "./ProfileForms";
import { StyleAccountBlock } from "./StyleAccountBlock";
import { ThemeAccountBlock } from "./ThemeAccountBlock";
import styles from "./AccountPage.module.css";

/**
 * «Дані» of /account: the personal and delivery data as rows, edited in place, the password,
 * «Твій стиль», «Мої мірки», the try-on photo (FULLA+) and «Налаштування» (the site theme).
 */
export function AccountDetails({
  buyer,
  edit,
  onEditClosed,
}: {
  buyer: BuyerMe;
  /** The card open for editing at first (?edit=…, «+ Додати» of «Огляд»). */
  edit: AccountEdit | null;
  /** A form was closed: ?edit leaves the address. */
  onEditClosed: () => void;
}) {
  const [personal, setPersonal] = useState(edit === "personal");
  const [delivery, setDelivery] = useState(edit === "delivery");
  return (
    <div className={styles.details}>
      <PersonalSection
        buyer={buyer}
        onEdit={() => setPersonal(true)}
        editor={
          personal ? (
            <PersonalDataForm
              buyer={buyer}
              onClose={() => {
                setPersonal(false);
                onEditClosed();
              }}
            />
          ) : null
        }
      />
      <DeliveryProfileBlock
        initialBuyerName={buyer.name}
        editing={delivery}
        onEditing={(open) => {
          setDelivery(open);
          if (!open) onEditClosed();
        }}
      />
      <PasswordForm email={buyer.email} />
      <StyleAccountBlock />
      <MeasurementsAccountBlock />
      <PlusAccountBlock photoOnly />
      <ThemeAccountBlock />
    </div>
  );
}

/** «Особисті дані»: hook-free; the form when one is given, else the rows with «Редагувати». */
export function PersonalSection({
  buyer,
  onEdit,
  editor = null,
}: {
  buyer: BuyerMe;
  onEdit: () => void;
  editor?: ReactNode;
}) {
  const rows: [label: string, value: string | null][] = [
    [t.nameLabel, buyer.name],
    [t.emailLabel, buyer.email],
    [t.phoneShortLabel, buyer.phone],
    [t.ageLabel, ageText(buyer.birthDate)],
  ];
  return (
    <section className={styles.favorites} aria-labelledby="account-personal">
      <div className={styles.cardHead}>
        <h2 id="account-personal" className={styles.favoritesTitle}>
          {t.personalTitle}
        </h2>
        {editor === null && (
          <button type="button" className={styles.editLink} onClick={onEdit}>
            <PencilIcon className={styles.editIcon} />
            <span>{t.edit}</span>
          </button>
        )}
      </div>
      {editor ?? (
        <dl className={styles.personal}>
          {rows.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>
                {value === null || value === "" ? (
                  <button
                    type="button"
                    className={styles.add}
                    aria-label={t.addLabel(label)}
                    onClick={onEdit}
                  >
                    {t.add}
                  </button>
                ) : (
                  value
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

/** «24 роки» from the full date of birth (ADR-0027), or null when missing or not a real date. */
function ageText(birthDate: unknown): string | null {
  const date = knownBirthDate(birthDate);
  return date === null ? null : t.age(ageFromBirthDate(date));
}
