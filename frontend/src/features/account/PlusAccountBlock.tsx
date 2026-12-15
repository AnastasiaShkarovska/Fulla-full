import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Link } from "react-router";
import { ApiError } from "../../api/client";
import type { SubscriptionStatus } from "../../api/types";
import { ConfirmDialog } from "../../shared/ConfirmDialog";
import { messages, plusTexts as t } from "../../shared/messages";
import {
  photoFileProblem,
  shrinkPhoto,
  tryOnPhotoUrl,
  useDeleteTryOnPhoto,
  usePlus,
  useUploadTryOnPhoto,
} from "../../shared/plus/plusApi";
import { TryOnTips } from "../../shared/plus/TryOnTips";
import styles from "./AccountPage.module.css";
import plusStyles from "./PlusAccountBlock.module.css";

/**
 * FULLA+ on /account (ADR-0030): the subscription in one line with the way to /plus, and
 * «Фото для примірки» — upload (after the consent), view, replace, delete. The photo block is
 * shown with FULLA+, and also after cancelling while a photo is still stored, so it can be
 * deleted at any time.
 */
export function PlusAccountBlock({
  photoOnly = false,
}: { photoOnly?: boolean } = {}) {
  const plus = usePlus();
  const upload = useUploadTryOnPhoto();
  const remove = useDeleteTryOnPhoto();
  // The chosen, not yet uploaded file and its preview URL, set and cleared together.
  const [chosen, setChosen] = useState<{ file: File; url: string } | null>(
    null,
  );
  const [consent, setConsent] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  // The preview URL is freed when another file is chosen, it is discarded or the block goes.
  useEffect(() => {
    if (chosen === null) return;
    return () => URL.revokeObjectURL(chosen.url);
  }, [chosen]);

  const setFile = (file: File | null) =>
    setChosen(file === null ? null : { file, url: URL.createObjectURL(file) });

  if (plus.status === null) return null;

  const choose = (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0] ?? null;
    event.target.value = "";
    setProblem(null);
    if (chosen === null) return;
    const wrong = photoFileProblem(chosen);
    if (wrong === "wrongType") {
      setFile(null);
      setProblem(t.photoWrongType);
      return;
    }
    if (wrong === "tooBig") {
      // A big photo (a phone camera's) is made smaller here instead of being refused.
      void shrinkPhoto(chosen).then((smaller) => {
        if (smaller === null) {
          setFile(null);
          setProblem(t.photoTooBig);
        } else {
          setFile(smaller);
        }
      });
      return;
    }
    setFile(chosen);
  };

  const send = () => {
    if (chosen === null || !consent) return;
    setProblem(null);
    upload.mutate(
      { file: chosen.file, consent },
      {
        onSuccess: () => {
          setFile(null);
          setConsent(false);
        },
        onError: (error) =>
          setProblem(
            error instanceof ApiError ? messages[error.code] : t.failed,
          ),
      },
    );
  };

  return (
    <>
      <PlusAccountSection
        photoOnly={photoOnly}
        status={plus.status}
        preview={chosen?.url ?? null}
        consent={consent}
        problem={problem}
        uploading={upload.isPending}
        deleting={remove.isPending}
        onChoose={choose}
        onConsent={setConsent}
        onUpload={send}
        onDiscard={() => setFile(null)}
        onDelete={() => setConfirming(true)}
      />
      <ConfirmDialog
        open={confirming}
        title={t.photoDeleteConfirmTitle}
        confirmLabel={t.photoDeleteConfirm}
        cancelLabel={t.photoDeleteKeep}
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          setProblem(null);
          remove.mutate(undefined, {
            onError: () => setProblem(t.failed),
          });
        }}
      />
    </>
  );
}

export interface PlusAccountSectionProps {
  /** Only «Фото для примірки» (on /plus), without the subscription line of /account. */
  photoOnly?: boolean;
  status: SubscriptionStatus;
  /** The chosen, not yet uploaded file (an object URL); null = none chosen. */
  preview: string | null;
  consent: boolean;
  problem: string | null;
  uploading: boolean;
  deleting: boolean;
  onChoose: (event: ChangeEvent<HTMLInputElement>) => void;
  onConsent: (consent: boolean) => void;
  onUpload: () => void;
  onDiscard: () => void;
  onDelete: () => void;
}

/** The markup of the block, without data hooks (the tests render it in node). */
export function PlusAccountSection({
  photoOnly = false,
  status,
  preview,
  consent,
  problem,
  uploading,
  deleting,
  onChoose,
  onConsent,
  onUpload,
  onDiscard,
  onDelete,
}: PlusAccountSectionProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const uploadedAt = status.tryOnPhotoUploadedAt;
  const showPhoto = status.active || uploadedAt !== null;
  // Only the photo, and there is none to show: no empty card.
  if (photoOnly && !showPhoto) return null;
  return (
    <section
      className={`${styles.favorites} ${styles.personalBlock}`}
      aria-labelledby={photoOnly ? "account-try-on-photo" : "account-plus"}
    >
      {!photoOnly && (
        <>
          <h2 id="account-plus" className={styles.favoritesTitle}>
            {t.accountTitle}
          </h2>
          <div className={styles.personalBody}>
            <p className={styles.count}>
              {status.active ? t.accountActive : t.accountInactive}
            </p>
            <Link to="/plus" className={styles.edit}>
              {status.active ? t.accountManage : t.subscribeCta}
            </Link>
          </div>
        </>
      )}

      {showPhoto && (
        <section
          id="try-on-photo"
          className={plusStyles.photoBlock}
          aria-labelledby="account-try-on-photo"
        >
          <h3 id="account-try-on-photo" className={plusStyles.photoTitle}>
            {t.photoTitle}
          </h3>
          {uploadedAt !== null ? (
            <img
              className={plusStyles.photo}
              src={tryOnPhotoUrl(uploadedAt)}
              alt={t.photoAlt}
            />
          ) : (
            preview === null && <p className={styles.count}>{t.photoEmpty}</p>
          )}

          {status.active ? (
            <>
              <p className={plusStyles.hint}>{t.photoHint}</p>
              <TryOnTips />
              {preview !== null && (
                <img
                  className={plusStyles.photo}
                  src={preview}
                  alt={t.photoAlt}
                  data-preview=""
                />
              )}
              <label className={plusStyles.consent}>
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(event) => onConsent(event.target.checked)}
                />
                <span>{t.photoConsent}</span>
              </label>
              <input
                ref={inputRef}
                className={plusStyles.fileInput}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={onChoose}
                aria-label={t.photoChoose}
                hidden
              />
              <div className={styles.deliveryActions}>
                {preview === null ? (
                  <button
                    type="button"
                    className={styles.edit}
                    onClick={() => inputRef.current?.click()}
                    disabled={uploading || deleting}
                  >
                    {uploadedAt === null ? t.photoChoose : t.photoReplace}
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      className={styles.edit}
                      onClick={onUpload}
                      disabled={!consent || uploading}
                    >
                      {uploading ? t.photoUploading : t.photoUpload}
                    </button>
                    <button
                      type="button"
                      className={plusStyles.plain}
                      onClick={onDiscard}
                      disabled={uploading}
                    >
                      {t.photoDiscard}
                    </button>
                  </>
                )}
              </div>
            </>
          ) : (
            <p className={plusStyles.hint}>{t.photoNeedsPlus}</p>
          )}

          {uploadedAt !== null && (
            <button
              type="button"
              className={plusStyles.delete}
              onClick={onDelete}
              disabled={deleting || uploading}
            >
              {deleting ? t.photoDeleting : t.photoDelete}
            </button>
          )}
          {problem !== null && (
            <p className={styles.error} role="alert">
              {problem}
            </p>
          )}
        </section>
      )}
    </section>
  );
}
