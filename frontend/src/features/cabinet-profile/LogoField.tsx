import { useEffect, useMemo, useState } from "react";
import { brandCabinetTexts } from "../../shared/messages";
import { messages } from "../../shared/messages";
import { IMAGE_MAX_BYTES, IMAGE_MIME_TYPES } from "../../shared/validation";
import styles from "./BrandProfilePage.module.css";

/** What the brand did with the logo since the profile was loaded. */
export type LogoChoice =
  { kind: "keep" } | { kind: "file"; file: File } | { kind: "remove" };

/** A chosen file the server would refuse (type, size): the error is shown, nothing is kept. */
export function logoFileProblem(file: File): string | null {
  return IMAGE_MIME_TYPES.includes(file.type) &&
    file.size > 0 &&
    file.size <= IMAGE_MAX_BYTES
    ? null
    : messages.IMAGE_INVALID;
}

/**
 * «Логотип» of the brand profile (US-22.1): one image, uploaded like the product photos
 * (POST /api/images when the profile is saved). It is shown on the brand's tile in the catalogue
 * and comes before the logo the import finds on the brand's site. The preview uses the tile's
 * look: the logo contained, the same air on every side.
 */
export function LogoField({
  currentUrl,
  choice,
  onChange,
}: {
  /** logoDisplayUrl of the loaded profile. */
  currentUrl: string | null;
  choice: LogoChoice;
  onChange: (choice: LogoChoice) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const preview = usePreviewUrl(choice, currentUrl);

  return (
    <div className={styles.logoField}>
      <span className={styles.logoLabel}>{brandCabinetTexts.logo}</span>
      <div className={styles.logoRow}>
        <span className={styles.logoPreview}>
          {preview !== null ? (
            <img src={preview} alt={brandCabinetTexts.logoAlt} />
          ) : (
            <span className={styles.logoEmpty}>
              {brandCabinetTexts.logoNone}
            </span>
          )}
        </span>
        <div className={styles.logoControls}>
          {/* The file input is the label's: one tab stop, the system file dialog. */}
          <label htmlFor="logo-file" className={styles.logoButton}>
            {preview !== null
              ? brandCabinetTexts.logoReplace
              : brandCabinetTexts.logoUpload}
          </label>
          <input
            id="logo-file"
            className={styles.logoInput}
            type="file"
            accept={IMAGE_MIME_TYPES.join(",")}
            aria-label={brandCabinetTexts.logo}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "logo-hint logo-error" : "logo-hint"}
            onChange={(event) => {
              const file = event.target.files?.[0];
              // The same file may be chosen again after «Прибрати логотип».
              event.target.value = "";
              if (!file) return;
              const problem = logoFileProblem(file);
              setError(problem);
              if (problem === null) onChange({ kind: "file", file });
            }}
          />
          {preview !== null && (
            <button
              type="button"
              className={styles.logoRemove}
              onClick={() => {
                setError(null);
                onChange({ kind: "remove" });
              }}
            >
              {brandCabinetTexts.removeLogo}
            </button>
          )}
          <p id="logo-hint" className={styles.logoHint}>
            {brandCabinetTexts.logoHint}
          </p>
        </div>
      </div>
      {error && (
        <p id="logo-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/** The picture to preview: the chosen file (an object URL, freed later), else the saved logo. */
function usePreviewUrl(
  choice: LogoChoice,
  currentUrl: string | null,
): string | null {
  const file = choice.kind === "file" ? choice.file : null;
  const fileUrl = useMemo(
    () =>
      file !== null && typeof URL.createObjectURL === "function"
        ? URL.createObjectURL(file)
        : null,
    [file],
  );
  useEffect(
    () => () => {
      if (fileUrl !== null) URL.revokeObjectURL(fileUrl);
    },
    [fileUrl],
  );
  if (choice.kind === "remove") return null;
  if (choice.kind === "file") return fileUrl;
  return currentUrl;
}
