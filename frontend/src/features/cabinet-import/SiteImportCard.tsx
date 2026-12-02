import { useId, useState, type ReactNode } from "react";
import { Link } from "react-router";
import type {
  BrandProfileResponse,
  ErrorCode,
  ImportStatus,
} from "../../api/types";
import { formatConsentDate } from "../../shared/consentDate";
import { ChevronDownIcon, InfoIcon } from "../../shared/icons";
import { errorCodeOf } from "../../shared/errors";
import { messages, siteImportTexts as t } from "../../shared/messages.uk";
import {
  useClockUntil,
  useImportStatus,
  useReloadProductsAfterRun,
  useSaveFeedUrl,
  useStartImport,
  useVerifySite,
} from "./api";
import {
  feedUrlProblem,
  formatDateTime,
  formatSyncedAt,
  formatTime,
  importStep,
  isRunning,
  isSiteVerified,
  lastSyncedAt,
  VERIFICATION_FILE_NAME,
  verificationFileText,
  verificationMetaTag,
  verificationRequired,
  waitUntil,
  websiteDomain,
} from "./siteImport";
import styles from "./SiteImportCard.module.css";

type Action = { pending: boolean; error: ErrorCode | null };

export type SiteImportViewProps = {
  profile: BrandProfileResponse;
  status: ImportStatus | null;
  /** From the status (`verificationRequired`); null while it loads. False = demo mode. */
  required: boolean | null;
  /** A moment in ms (the status' fetch time): «next import at …» shows if it is later. */
  now: number;
  verify: Action & { onVerify: () => void };
  start: Action & { onStart: () => void };
  feed: Action & { saved: boolean; onSave: (feedUrl: string | null) => void };
};

/** «Скопіювати мета-тег» with its own short result line. */
function CopyButton({ text }: { text: string }) {
  const [result, setResult] = useState<"copied" | "failed" | null>(null);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setResult("copied");
    } catch {
      setResult("failed");
    }
  }
  return (
    <span className={styles.inlineAction}>
      <button
        type="button"
        className={styles.secondary}
        onClick={() => void copy()}
      >
        {t.copy}
      </button>
      <span role="status" className={styles.small}>
        {result === "copied"
          ? t.copied
          : result === "failed"
            ? t.copyFailed
            : ""}
      </span>
    </span>
  );
}

/** Saves the token as fulla-verification.txt (a Blob URL: nothing is requested). */
function downloadVerificationFile(token: string) {
  const blob = new Blob([verificationFileText(token)], { type: "text/plain" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = VERIFICATION_FILE_NAME;
  link.click();
  URL.revokeObjectURL(url);
}

function VerifyStep({
  domain,
  token,
  verify,
}: {
  domain: string;
  token: string | null;
  verify: SiteImportViewProps["verify"];
}) {
  const headingId = useId();
  return (
    <section className={styles.step} aria-labelledby={headingId}>
      <h3 id={headingId} className={styles.stepTitle}>
        {t.stepVerify}
      </h3>
      <p className={styles.text}>{t.verifyIntro(domain)}</p>
      <ol className={styles.methods}>
        {token !== null && (
          <li className={styles.method}>
            <h4 className={styles.methodTitle}>{t.methodMeta}</h4>
            <p className={styles.small}>{t.methodMetaHint}</p>
            <code className={styles.code}>{verificationMetaTag(token)}</code>
            <CopyButton text={verificationMetaTag(token)} />
          </li>
        )}
        {token !== null && (
          <li className={styles.method}>
            <h4 className={styles.methodTitle}>{t.methodFile}</h4>
            <p className={styles.small}>{t.methodFileHint(domain)}</p>
            <button
              type="button"
              className={styles.secondary}
              onClick={() => downloadVerificationFile(token)}
            >
              {t.downloadFile}
            </button>
          </li>
        )}
        <li className={styles.method}>
          <h4 className={styles.methodTitle}>{t.methodEmail}</h4>
          <p className={styles.small}>{t.methodEmailHint(domain)}</p>
        </li>
      </ol>
      <button
        type="button"
        className={styles.primary}
        disabled={verify.pending}
        onClick={verify.onVerify}
      >
        {verify.pending ? t.verifying : t.verify}
      </button>
      {verify.error !== null && (
        <p className={styles.error} role="alert">
          {messages[verify.error]}
        </p>
      )}
    </section>
  );
}

/**
 * A folded block: native <details>/<summary> (keyboard and screen readers for free), a chevron
 * that turns, a smooth opening where the browser can animate `::details-content`. `defaultOpen`
 * is read once: afterwards the brand decides.
 */
function Disclosure({
  summary,
  defaultOpen = false,
  className,
  children,
}: {
  summary: ReactNode;
  defaultOpen?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <details
      className={[styles.disclosure, className].filter(Boolean).join(" ")}
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className={styles.summaryLine}>
        <span>{summary}</span>
        <ChevronDownIcon className={styles.chevron} />
      </summary>
      <div className={styles.disclosureBody}>{children}</div>
    </details>
  );
}

function FeedField({
  profile,
  domain,
  feed,
}: {
  profile: BrandProfileResponse;
  domain: string;
  feed: SiteImportViewProps["feed"];
}) {
  const inputId = useId();
  const hintId = useId();
  const errorId = useId();
  const [value, setValue] = useState(profile.feedUrl ?? "");
  const [touched, setTouched] = useState(false);
  // A feed on another host (a Prom export) once the site is verified (ADR-0017, addendum (4)).
  const verified = isSiteVerified(profile);
  const problem = feedUrlProblem(value, domain, verified);
  const locallyValid = problem === null;
  const serverInvalid = feed.error === "PROFILE_INVALID";
  const showInvalid = (touched && !locallyValid) || serverInvalid;
  const invalidText =
    problem === "needs-verified-site"
      ? t.feedForeignLocked
      : verified
        ? t.feedInvalidHttps
        : t.feedInvalid(domain);
  const otherError =
    feed.error !== null && !serverInvalid ? messages[feed.error] : null;

  return (
    <form
      className={styles.feed}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setTouched(true);
        if (!locallyValid) return;
        const trimmed = value.trim();
        feed.onSave(trimmed === "" ? null : trimmed);
      }}
    >
      <label htmlFor={inputId} className={styles.label}>
        {t.feedLabel}
      </label>
      <div className={styles.feedRow}>
        <input
          id={inputId}
          type="url"
          inputMode="url"
          placeholder={`https://${domain}/google-feed.xml`}
          value={value}
          aria-invalid={showInvalid ? true : undefined}
          aria-describedby={showInvalid ? `${hintId} ${errorId}` : hintId}
          onChange={(event) => setValue(event.target.value)}
          onBlur={() => setTouched(true)}
        />
        <button
          type="submit"
          className={styles.secondary}
          disabled={feed.pending}
        >
          {feed.pending ? t.savingFeed : t.saveFeed}
        </button>
      </div>
      <p id={hintId} className={styles.small}>
        {verified ? t.feedHintVerified : t.feedHint}
      </p>
      {!verified && !(showInvalid && problem === "needs-verified-site") && (
        <p className={styles.small}>{t.feedForeignLocked}</p>
      )}
      {showInvalid && (
        <p id={errorId} className={styles.error} role="alert">
          {invalidText}
        </p>
      )}
      {otherError !== null && (
        <p className={styles.error} role="alert">
          {otherError}
        </p>
      )}
      <p role="status" className={styles.small}>
        {feed.saved && !feed.pending ? t.feedSaved : ""}
      </p>
    </form>
  );
}

/** «Налаштування фіду»: folded once a feed is saved or the format was found by itself. */
function FeedSettings({
  profile,
  domain,
  status,
  feed,
}: {
  profile: BrandProfileResponse;
  domain: string;
  status: ImportStatus | null;
  feed: SiteImportViewProps["feed"];
}) {
  const known = Boolean(profile.feedUrl) || Boolean(status?.method);
  return (
    <Disclosure summary={t.feedSettings} defaultOpen={!known}>
      <FeedField profile={profile} domain={domain} feed={feed} />
      <Disclosure summary={t.feedWhere} className={styles.nested}>
        <ul className={styles.list}>
          {t.feedSources.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <p className={styles.small}>{t.feedFormats}</p>
      </Disclosure>
    </Disclosure>
  );
}

/** The order of the skip reasons in the report. */
const SKIP_REASONS = [
  "notClothing",
  "soldOut",
  "notUah",
  "noPhoto",
  "other",
] as const;

/** `total − imported`: the products of the listing that are not in FULLA. */
export function skippedCount(status: ImportStatus): number {
  return Math.max(0, status.total - status.imported);
}

/** «Знайдено / Імпортовано / Пропущено» of the last import (ADR-0017, addendum 2026-12-02). */
export function ImportStats({ status }: { status: ImportStatus }) {
  const tiles = [
    [t.statFound, status.total],
    [t.statImported, status.imported],
    [t.statSkipped, skippedCount(status)],
  ] as const;
  return (
    <dl className={styles.stats}>
      {tiles.map(([label, value]) => (
        <div key={label} className={styles.stat}>
          <dt className={styles.statLabel}>{label}</dt>
          <dd className={styles.statValue}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** «Чому N товарів не імпортовано?»: one line per reason that happened; nothing when 0. */
export function SkipReasons({ status }: { status: ImportStatus }) {
  const count = skippedCount(status);
  const reasons = SKIP_REASONS.filter((reason) => status.skippedBy[reason] > 0);
  if (count === 0 || reasons.length === 0) return null;
  return (
    <Disclosure summary={t.skippedTitle(count)}>
      <ul className={styles.list}>
        {reasons.map((reason) => (
          <li key={reason}>
            {t.skippedReasons[reason](status.skippedBy[reason])}
          </li>
        ))}
      </ul>
    </Disclosure>
  );
}

/** The «i» by «Оновлено …»: its hint shows on hover and on keyboard focus; Esc hides it. */
function AutoRefreshInfo() {
  const tipId = useId();
  return (
    <span className={styles.info}>
      <button
        type="button"
        className={styles.infoButton}
        aria-label={t.autoRefreshLabel}
        aria-describedby={tipId}
        onKeyDown={(event) => {
          if (event.key === "Escape") event.currentTarget.blur();
        }}
      >
        <InfoIcon />
      </button>
      <span id={tipId} role="tooltip" className={styles.tooltip}>
        {t.autoRefresh}
      </span>
    </span>
  );
}

/**
 * Progress while running; after it the numbers, «Оновлено … · Формат: …» and the new / changed
 * cards, or the error (role="status", aria-live).
 */
function ImportProgress({
  status,
  synced,
  now,
}: {
  status: ImportStatus | null;
  synced: string | null;
  now: number;
}) {
  const running = isRunning(status);
  const done = status?.status === "DONE";
  const meta = [
    synced !== null ? t.updatedAt(formatSyncedAt(synced, now)) : null,
    status?.method ? t.format[status.method] : null,
  ].filter((part) => part !== null);
  // 304 (ADR-0017, addendum (4)): the numbers are those of the import that was not repeated.
  const unchanged =
    done && status.feedNotModified && status.feedUnchangedSince !== null
      ? t.feedUnchanged(formatDateTime(status.feedUnchangedSince))
      : null;
  const changes =
    done && unchanged === null ? t.changes(status.created, status.updated) : "";
  return (
    <div className={styles.progress} role="status" aria-live="polite">
      {running && (
        <>
          <span className={styles.bar} aria-hidden="true" />
          <p className={styles.text}>{t.running}</p>
        </>
      )}
      {done && <ImportStats status={status} />}
      {!running && meta.length > 0 && (
        <p className={styles.meta}>
          <span>{meta.join(" · ")}</span>
          {synced !== null && <AutoRefreshInfo />}
        </p>
      )}
      {unchanged !== null && <p className={styles.small}>{unchanged}</p>}
      {changes !== "" && <p className={styles.small}>{changes}</p>}
      {done && unchanged === null && status.hidden > 0 && (
        <p className={styles.small}>{t.hidden(status.hidden)}</p>
      )}
      {status?.status === "FAILED" && (
        <p className={styles.error}>
          {t.failed}
          {status.errorCode !== null && `: ${messages[status.errorCode]}`}
        </p>
      )}
    </div>
  );
}

function ImportStep({
  profile,
  domain,
  status,
  now,
  demo,
  start,
  feed,
}: {
  profile: BrandProfileResponse;
  domain: string;
  status: ImportStatus | null;
  now: number;
  /** Demo mode: no ownership check; the «Демо» badge instead of «Сайт … підтверджено». */
  demo: boolean;
  start: SiteImportViewProps["start"];
  feed: SiteImportViewProps["feed"];
}) {
  const running = isRunning(status);
  // The 10-minute limit: the button is disabled, only its title says until when.
  const blockedUntil = running ? null : waitUntil(status, now);
  const hint =
    blockedUntil === null ? undefined : t.syncAgainAt(formatTime(blockedUntil));
  // After the first successful import the same button is «Оновити з сайту».
  const synced = lastSyncedAt(status);
  return (
    <>
      {!demo && profile.siteVerifiedAt && (
        <p className={styles.verified}>
          <span className={styles.check} aria-hidden="true">
            ✓
          </span>
          {t.verifiedOn(domain, formatConsentDate(profile.siteVerifiedAt))}
        </p>
      )}
      <ImportProgress status={status} synced={synced} now={now} />
      <div className={styles.actions}>
        <button
          type="button"
          className={styles.primary}
          disabled={running || start.pending || blockedUntil !== null}
          title={hint}
          onClick={start.onStart}
        >
          {start.pending
            ? t.importStarting
            : synced !== null
              ? t.syncNow
              : t.importFrom(domain)}
        </button>
        {(synced !== null || status?.status === "DONE") && (
          <Link className={styles.secondary} to="/brand/products">
            {t.viewDrafts}
          </Link>
        )}
      </div>
      {start.error !== null && (
        <p className={styles.error} role="alert">
          {messages[start.error]}
        </p>
      )}
      {status?.status === "DONE" && <SkipReasons status={status} />}
      <FeedSettings
        profile={profile}
        domain={domain}
        status={status}
        feed={feed}
      />
    </>
  );
}

/** «Імпорт з сайту» (ADR-0017), every state from props: rendered as is by the tests. */
export function SiteImportView({
  profile,
  status,
  required,
  now,
  verify,
  start,
  feed,
}: SiteImportViewProps) {
  const titleId = useId();
  const step = importStep(profile, required);
  const demo = required === false;
  // In demo mode the import reads the website's domain; otherwise the verified one.
  const domain =
    (demo ? null : profile.siteDomain) ??
    websiteDomain(profile.websiteUrl) ??
    "";
  return (
    <section className={styles.card} aria-labelledby={titleId}>
      <header className={styles.header}>
        <div className={styles.titleRow}>
          <h2 id={titleId} className={styles.title}>
            {t.title}
          </h2>
          {demo && (
            <span className={styles.badge} title={t.demoHint}>
              {t.demoBadge}
              <span className={styles.visuallyHidden}>: {t.demoHint}</span>
            </span>
          )}
        </div>
        <p className={styles.intro}>{t.intro}</p>
      </header>
      {step === "no-website" && (
        <p className={styles.text}>
          <Link to="/brand/profile">{t.addWebsite}</Link>
        </p>
      )}
      {step === "loading" && <p className={styles.small}>{t.loading}</p>}
      {step === "verify" && (
        <VerifyStep
          domain={domain}
          token={profile.verificationToken || null}
          verify={verify}
        />
      )}
      {step === "ready" && (
        <ImportStep
          profile={profile}
          domain={domain}
          status={status}
          now={now}
          demo={demo}
          start={start}
          feed={feed}
        />
      )}
    </section>
  );
}

function errorOf(error: unknown): ErrorCode | null {
  return error === null || error === undefined ? null : errorCodeOf(error);
}

/** The card on /brand: queries, mutations and the polling around {@link SiteImportView}. */
export function SiteImportCard({ profile }: { profile: BrandProfileResponse }) {
  // The status also says whether the ownership check is required (demo mode), so it is
  // loaded as soon as there is a website.
  const statusQuery = useImportStatus(Boolean(profile.websiteUrl));
  const startImport = useStartImport();
  const verifySite = useVerifySite();
  const saveFeed = useSaveFeedUrl();
  const status = statusQuery.data ?? null;
  const clock = useClockUntil(status?.nextAllowedAt);
  const required = verificationRequired(
    statusQuery.data,
    statusQuery.isPending && statusQuery.fetchStatus !== "idle",
  );

  useReloadProductsAfterRun(status);

  return (
    <SiteImportView
      profile={profile}
      status={status}
      required={required}
      // When the status was read: «next import at …» is shown if that time was still ahead.
      now={clock}
      verify={{
        pending: verifySite.isPending,
        error: errorOf(verifySite.error),
        onVerify: () => verifySite.mutate(),
      }}
      start={{
        pending: startImport.isPending,
        error: errorOf(startImport.error),
        onStart: () => startImport.mutate(),
      }}
      feed={{
        pending: saveFeed.isPending,
        error: errorOf(saveFeed.error),
        saved: saveFeed.isSuccess,
        onSave: (feedUrl) => saveFeed.mutate({ profile, feedUrl }),
      }}
    />
  );
}
