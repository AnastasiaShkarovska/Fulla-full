import {
  useState,
  type FocusEvent,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { wardrobeTexts as w } from "../../shared/messages.uk";
import {
  HEDGEHOG_NAME_MAX,
  hedgehogNameValue,
  isValidHedgehogName,
} from "../../shared/validation";
import styles from "./HedgehogWardrobePage.module.css";

/**
 * The hedgehog's name under the big avatar on /account/hedgehog. Without a name: a small field
 * «Придумай ім'я своєму їжачку» and «Зберегти». With a name: the name in the heading font, a
 * pencil button (36×36, «Змінити ім'я їжачка») and a small «Змінити ім'я» under it; a click on
 * any of the three turns the name into the field, its text selected, with «Зберегти» and
 * «Скасувати». Enter saves, Escape cancels. A blank field saves «no name» (the placeholder field
 * comes back). Not the rule (1–20 letters, digits, space, hyphen, apostrophe) → a red line under
 * the field and «Зберегти» is off; nothing is sent. The saved name goes into the shared avatar
 * query (useAvatarItems.rename), so the wardrobe, /account and the header show it at once.
 */
export function HedgehogNameField({
  name,
  onSave,
}: {
  name: string | null;
  /** Rejects when the server refuses or cannot be reached. */
  onSave: (name: string | null) => Promise<void>;
}) {
  const [state, setState] = useState<NameEditState>(NAME_IDLE);
  const [saving, setSaving] = useState(false);

  return (
    <HedgehogNameView
      name={name}
      editing={state.editing}
      draft={state.draft}
      saving={saving}
      failed={state.failed}
      onDraft={(value) => setState((current) => typeDraft(current, value))}
      onEdit={() => setState(startEditing(name))}
      onCancel={() => setState(NAME_IDLE)}
      onSubmit={async () => {
        if (saving) return;
        setSaving(true);
        const next = await submitName(state, onSave);
        setSaving(false);
        setState(next);
      }}
    />
  );
}

/** The field's state: plain data and functions, so the tests run the same steps as the page. */
export interface NameEditState {
  /** The name is being changed (there is one); without a name the field is always shown. */
  editing: boolean;
  draft: string;
  /** The last save failed. */
  failed: boolean;
}

/** Not editing (also after «Скасувати» / Escape and after a save). */
export const NAME_IDLE: NameEditState = {
  editing: false,
  draft: "",
  failed: false,
};

/** A click on the name, the pencil or «Змінити ім'я»: the field with the current name. */
export function startEditing(name: string | null): NameEditState {
  return { editing: true, draft: name ?? "", failed: false };
}

export function typeDraft(state: NameEditState, value: string): NameEditState {
  return { ...state, draft: value, failed: false };
}

/** «Зберегти» or Enter: saved → idle; an invalid name stays (not sent); failed → says so. */
export async function submitName(
  state: NameEditState,
  onSave: (name: string | null) => Promise<void>,
): Promise<NameEditState> {
  const result = await saveHedgehogName(state.draft, onSave);
  if (result === "saved") return NAME_IDLE;
  return { ...state, failed: result === "failed" };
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
      <div className={styles.nameShow}>
        <div className={styles.nameLine}>
          {/* A click on the name edits it too; for the keyboard the pencil and the link do it,
              so the name itself is not one more tab stop. */}
          <button
            type="button"
            className={styles.nameText}
            tabIndex={-1}
            onClick={onEdit}
          >
            {name}
          </button>
          <button
            type="button"
            className={styles.namePencil}
            aria-label={w.nameEditLabel}
            title={w.nameEditHint}
            onClick={onEdit}
          >
            <PencilIcon />
          </button>
        </div>
        <button type="button" className={styles.nameEditLink} onClick={onEdit}>
          {w.nameEditLink}
        </button>
      </div>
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
          // Focus only when the buyer chose to edit the name, never on opening the page; the
          // current name is selected, so typing replaces it.
          autoFocus={editing}
          onFocus={(event: FocusEvent<HTMLInputElement>) => {
            if (editing) event.currentTarget.select();
          }}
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
        {editing && (
          <button
            type="button"
            className={styles.nameCancel}
            onClick={onCancel}
          >
            {w.nameCancel}
          </button>
        )}
      </div>
      {(invalid || failed) && (
        <p id={ERROR_ID} className={styles.nameError}>
          {invalid ? w.nameInvalid : w.nameSaveFailed}
        </p>
      )}
    </form>
  );
}

/** A pencil, 20×20, in the current colour (the button's #5E7046). */
function PencilIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z" />
    </svg>
  );
}
