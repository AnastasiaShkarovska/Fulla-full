import { useState, type FormEvent, type KeyboardEvent } from "react";
import { wardrobeTexts as w } from "../../shared/messages.uk";
import {
  HEDGEHOG_NAME_MAX,
  hedgehogNameValue,
  isValidHedgehogName,
} from "../../shared/validation";
import styles from "./HedgehogWardrobePage.module.css";

/**
 * The hedgehog's name under the big avatar on /account/hedgehog. Without a name: a small field
 * «Придумай ім'я своєму їжачку» and «Зберегти». With a name: the name in the heading font and ✎;
 * a click on either turns it into the field. Enter saves, Escape cancels. A blank field saves
 * «no name». Not the rule (1–20 letters, digits, space, hyphen, apostrophe) → a red line under
 * the field and «Зберегти» is off; nothing is sent.
 */
export function HedgehogNameField({
  name,
  onSave,
}: {
  name: string | null;
  /** Rejects when the server refuses or cannot be reached. */
  onSave: (name: string | null) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  return (
    <HedgehogNameView
      name={name}
      editing={editing}
      draft={draft}
      saving={saving}
      failed={failed}
      onDraft={(value) => {
        setDraft(value);
        setFailed(false);
      }}
      onEdit={() => {
        setDraft(name ?? "");
        setFailed(false);
        setEditing(true);
      }}
      onCancel={() => {
        setDraft("");
        setFailed(false);
        setEditing(false);
      }}
      onSubmit={async () => {
        if (saving) return;
        setSaving(true);
        const result = await saveHedgehogName(draft, onSave);
        setSaving(false);
        if (result === "saved") {
          setDraft("");
          setEditing(false);
        }
        setFailed(result === "failed");
      }}
    />
  );
}

/**
 * Sends the field: trimmed, blank = remove the name. A name that breaks the rule is never sent
 * ("invalid"); "failed" = the server refused or could not be reached.
 */
export async function saveHedgehogName(
  draft: string,
  onSave: (name: string | null) => Promise<void>,
): Promise<"saved" | "invalid" | "failed"> {
  if (!isValidHedgehogName(draft)) return "invalid";
  try {
    await onSave(hedgehogNameValue(draft));
    return "saved";
  } catch {
    return "failed";
  }
}

export interface HedgehogNameViewProps {
  name: string | null;
  /** The name is being changed (there is one); without a name the field is always shown. */
  editing: boolean;
  draft: string;
  saving: boolean;
  /** The last save failed. */
  failed: boolean;
  onDraft: (value: string) => void;
  onEdit: () => void;
  onCancel: () => void;
  onSubmit: () => void;
}

const ERROR_ID = "hedgehog-name-error";

/** Hook-free markup (rendered and clicked by the tests without a DOM). */
export function HedgehogNameView({
  name,
  editing,
  draft,
  saving,
  failed,
  onDraft,
  onEdit,
  onCancel,
  onSubmit,
}: HedgehogNameViewProps) {
  if (name !== null && !editing) {
    return (
      <button
        type="button"
        className={styles.nameShow}
        aria-label={w.nameEdit(name)}
        title={w.nameEdit(name)}
        onClick={onEdit}
      >
        <span className={styles.nameText}>{name}</span>
        <span className={styles.namePencil} aria-hidden="true">
          ✎
        </span>
      </button>
    );
  }

  const invalid = !isValidHedgehogName(draft);
  return (
    <form
      className={styles.nameForm}
      noValidate
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <div className={styles.nameRow}>
        <input
          className={styles.nameInput}
          type="text"
          value={draft}
          placeholder={w.namePlaceholder}
          aria-label={w.nameLabel}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid || failed ? ERROR_ID : undefined}
          // A little room over the limit, so the rule can be explained instead of cutting.
          maxLength={HEDGEHOG_NAME_MAX * 2}
          autoComplete="off"
          // Focus only when the buyer chose to edit the name, never on opening the page.
          autoFocus={editing}
          onChange={(event) => onDraft(event.target.value)}
          onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
            if (event.key !== "Escape") return;
            event.preventDefault();
            onCancel();
          }}
        />
        <button
          type="submit"
          className={styles.nameSave}
          disabled={invalid || saving}
        >
          {w.nameSave}
        </button>
      </div>
      {(invalid || failed) && (
        <p id={ERROR_ID} className={styles.nameError}>
          {invalid ? w.nameInvalid : w.nameSaveFailed}
        </p>
      )}
    </form>
  );
}
