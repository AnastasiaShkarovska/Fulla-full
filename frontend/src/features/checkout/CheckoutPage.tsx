import { useQueryClient } from "@tanstack/react-query";
import { recommendationsRootKey } from "../favorites/forYouRules";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useReducedMotion } from "motion/react";
import { Link, useNavigate } from "react-router";
import { ApiError } from "../../api/client";
import type {
  Cart,
  CartLine,
  PaymentMethod,
  PaymentRedirect,
} from "../../api/types";
import {
  BonusToggle,
  DiscountLines,
  PromoField,
} from "../../shared/cart/Discounts";
import { PROMO_ERRORS, useCheckoutQuote } from "../../shared/cart/quote";
import { useAppConfig } from "../../shared/appConfig";
import { useBuyerSession } from "../../shared/buyerSession";
import { cartQueryKey, useCart } from "../../shared/cart/cartApi";
import { availableGroups, sizeName } from "../../shared/cart/cartView";
import styles from "../../shared/cart/shop.module.css";
import css from "./CheckoutPage.module.css";
import { useDocumentTitle } from "../../shared/documentTitle";
import {
  DeliveryFields,
  FieldError,
  FieldGrid,
  RecipientFields,
  TextField,
} from "../../shared/delivery/DeliveryFields";
import {
  deliveryText,
  prefillFromProfile,
} from "../../shared/delivery/deliveryForm";
import {
  deliveryProfileQueryKey,
  useDeliveryProfile,
} from "../../shared/delivery/deliveryProfileApi";
import {
  cartTexts,
  checkoutTexts as t,
  errorText,
  tailoringTexts,
} from "../../shared/messages";
import {
  hasTailored,
  parcelLeadTime,
} from "../../shared/tailoring/checkoutTailoring";
import { NotFoundPage } from "../../shared/NotFoundPage";
import { PageHeading } from "../../shared/PageHeading/PageHeading";
import { formatPrice } from "../../shared/price";
import { goToPayment, placeOrder, saveDeliveryAfterOrder } from "./api";
import { QrPayDialog } from "./QrPayDialog";
import { QrIcon } from "../../shared/icons";
import {
  advanceStep,
  allErrors,
  initialSteps,
  openStepsWithErrors,
  stepDone,
  toggleStep,
  type StepsState,
} from "./checkoutSteps";
import {
  contactErrors,
  deliveryErrors,
  EMPTY_CHECKOUT,
  prefillFromBuyer,
  shouldSaveProfile,
  toRequest,
  type CheckoutValues,
  type FieldErrors,
} from "./checkoutForm";

const STEPS = [
  t.stepContacts,
  t.stepDelivery,
  t.stepPayment,
  t.stepConfirm,
] as const;

/**
 * /checkout (ADR-0029): Контакти → Доставка → Оплата → Підтвердження on one page. A finished
 * step folds into a summary with «Змінити». The order is placed with the total the buyer sees;
 * if a price changed meanwhile the server refuses it and the new cart is shown.
 */
export function CheckoutPage() {
  useDocumentTitle(`${t.title} — FULLA`);
  const config = useAppConfig();
  const cart = useCart();
  if (config.isPending || (config.data?.checkoutEnabled && cart.isPending)) {
    return <p role="status">{cartTexts.loading}</p>;
  }
  if (config.data?.checkoutEnabled !== true) return <NotFoundPage />;
  if (cart.data === undefined || !cart.data.readyForCheckout) {
    return (
      <section className={css.page} aria-labelledby="checkout-title">
        <CheckoutHead />
        <p>{t.emptyCart}</p>
      </section>
    );
  }
  return <CheckoutForm cart={cart.data} />;
}

/** «← Повернутися до кошика» on the left, «Оформлення замовлення» in the middle, as on /cart. */
export function CheckoutHead() {
  return (
    <PageHeading
      backTo="/cart"
      backLabel={t.backToCart}
      title={t.title}
      titleId="checkout-title"
    />
  );
}

function CheckoutForm({ cart }: { cart: Cart }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { buyer } = useBuyerSession();
  const [values, setValues] = useState<CheckoutValues>(EMPTY_CHECKOUT);
  const [steps, setSteps] = useState<StepsState>(() =>
    initialSteps(EMPTY_CHECKOUT),
  );
  // Until the buyer opens or closes a step, a prefill may move the start to the first empty one.
  const [stepsTouched, setStepsTouched] = useState(false);
  // After «Далі» / a failed submit: what to scroll to and focus once the steps have rendered.
  const [pendingFocus, setPendingFocus] = useState<
    { kind: "step"; index: number } | { kind: "error" } | null
  >(null);
  const stepsRef = useRef<HTMLDivElement | null>(null);
  const reducedMotion = useReducedMotion() === true;
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  // «Під мірки» (api.md §2.8): «Я розумію» under the no-return warning is required.
  const [understood, setUnderstood] = useState(false);
  const [understoodError, setUnderstoodError] = useState(false);
  const understoodRef = useRef<HTMLInputElement>(null);
  const [submitting, setSubmitting] = useState(false);
  // «QR-кодом через застосунок банку»: the placed order's payment page, shown as a QR code.
  const [qrPayment, setQrPayment] = useState<{
    orderNumber: string;
    amountUah: number;
    redirect: PaymentRedirect;
  } | null>(null);
  const [prefilled, setPrefilled] = useState(false);
  const deliveryProfile = useDeliveryProfile();
  const savedProfile = buyer !== null ? deliveryProfile.data : undefined;
  const [profilePrefilled, setProfilePrefilled] = useState(false);
  // The fields the buyer has typed in: a profile that arrives later never overwrites them.
  const [touched, setTouched] = useState<ReadonlySet<string>>(new Set());
  // «Зберегти ці дані для наступних замовлень»: on by default while nothing is saved yet.
  const [saveChoice, setSaveChoice] = useState<boolean | null>(null);
  // «Знижки й акції»: the server's quote (promo code, bonuses); its total is what is charged.
  const discounts = useCheckoutQuote(cart);
  const [promoInput, setPromoInput] = useState("");
  const totalUah = discounts.quote?.totalUah ?? cart.totalUah;
  // ADR-0033: FULLA's own discounts are off while the money goes to the brands.
  const platformDiscounts =
    useAppConfig().data?.platformFundedDiscounts === true;
  // The methods every brand of the cart accepts; an older backend says nothing (= both).
  const methods = discounts.quote?.paymentMethods ?? ALL_METHODS;
  // Only the brands with an available line ship a parcel (the others stay in the cart).
  const brandCount = availableGroups(cart.groups).length;
  const tailored = hasTailored(cart);
  // A method a brand does not accept is never sent: the first accepted one takes its place.
  const paymentMethod: PaymentMethod =
    methods.includes(values.paymentMethod) || methods.length === 0
      ? values.paymentMethod
      : methods[0]!;
  const payByQr = paymentMethod === "CARD" && values.payByQr;
  const saveProfile = shouldSaveProfile(
    buyer !== null,
    saveChoice,
    savedProfile,
  );

  // The account arrives after the first render: fill in what the buyer has not typed; then
  // «Дані для доставки» on top of the account's name and phone, again never over typing.
  // Both may come in the same render, so one after the other on the same values.
  let filled = values;
  if (!prefilled && buyer !== null) {
    setPrefilled(true);
    filled = prefillFromBuyer(filled, buyer);
  }
  if (!profilePrefilled && savedProfile !== undefined) {
    setProfilePrefilled(true);
    if (savedProfile !== null) {
      filled = prefillFromProfile(filled, savedProfile, touched);
    }
  }
  if (filled !== values) {
    setValues(filled);
    // The start moves to the first step still empty, unless the buyer has moved already.
    if (!stepsTouched) setSteps(initialSteps(filled));
  }

  // «Далі»: the next step into view (below the bar) once open, its header focused; a failed
  // submit: the first field with an error focused. After the 200ms of the height animation.
  useEffect(() => {
    if (pendingFocus === null) return;
    const timer = setTimeout(
      () => {
        setPendingFocus(null);
        const root = stepsRef.current;
        if (root === null) return;
        if (pendingFocus.kind === "error") {
          root
            .querySelector<HTMLElement>('[aria-invalid="true"]')
            ?.focus({ preventScroll: false });
          return;
        }
        const card = root.querySelector<HTMLElement>(
          `[data-step="${pendingFocus.index}"]`,
        );
        if (card === null) return;
        card
          .querySelector<HTMLElement>("[data-step-toggle]")
          ?.focus({ preventScroll: true });
        if (card.getBoundingClientRect().bottom > window.innerHeight) {
          card.scrollIntoView({
            block: "start",
            behavior: reducedMotion ? "auto" : "smooth",
          });
        }
      },
      pendingFocus.kind === "step" && !reducedMotion ? STEP_ANIMATION_MS : 0,
    );
    return () => clearTimeout(timer);
  }, [pendingFocus, reducedMotion]);

  const toggle = (index: number) => {
    setStepsTouched(true);
    setSteps((current) => toggleStep(current, index));
  };

  const update = (patch: Partial<CheckoutValues>) => {
    setTouched((current) => new Set([...current, ...Object.keys(patch)]));
    setValues((current) => ({ ...current, ...patch }));
    setErrors((current) => {
      const next = { ...current };
      for (const key of Object.keys(patch)) {
        delete next[key as keyof CheckoutValues];
      }
      return next;
    });
  };

  const next = (index: number, found: FieldErrors) => {
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setStepsTouched(true);
    setSteps((current) => advanceStep(current, index));
    setPendingFocus({ kind: "step", index: index + 1 });
  };

  /** Errors after the final button: their steps open, the first field gets the focus. */
  const showErrors = (found: FieldErrors) => {
    setErrors(found);
    setStepsTouched(true);
    setSteps((current) => openStepsWithErrors(current, found));
    setPendingFocus({ kind: "error" });
  };

  const submit = async () => {
    // A closed step may be empty: everything is checked here.
    const found = allErrors(values);
    if (Object.keys(found).length > 0) {
      showErrors(found);
      return;
    }
    if (tailored && !understood) {
      setUnderstoodError(true);
      understoodRef.current?.focus();
      return;
    }
    setErrors({});
    setSubmitting(true);
    setFormError(null);
    try {
      const placed = await placeOrder({
        ...toRequest({ ...values, paymentMethod }, totalUah),
        promoCode: discounts.promoCode,
        useBonuses: discounts.useBonuses,
      });
      queryClient.removeQueries({ queryKey: cartQueryKey });
      // «Для тебе»: the last purchase changes its rows.
      void queryClient.invalidateQueries({ queryKey: recommendationsRootKey });
      const saved = await saveDeliveryAfterOrder(values, saveProfile);
      if (saved !== null && buyer !== null) {
        queryClient.setQueryData(deliveryProfileQueryKey(buyer.id), saved);
      }
      if ((placed.brandPayments?.length ?? 0) > 1) {
        // ADR-0033: one payment per brand, «Оплата 1 з N» first.
        await navigate(
          `/checkout/pay?order=${encodeURIComponent(placed.orderNumber)}`,
        );
      } else if (placed.payment !== undefined && payByQr) {
        // The QR code of the payment page; this window waits for the payment.
        setQrPayment({
          orderNumber: placed.orderNumber,
          amountUah: placed.totalUah,
          redirect: placed.payment,
        });
      } else if (placed.payment !== undefined) {
        goToPayment(placed.payment, (path) => void navigate(path));
      } else {
        await navigate(
          `/checkout/success?order=${encodeURIComponent(placed.orderNumber)}`,
        );
      }
    } catch (error) {
      setSubmitting(false);
      if (!(error instanceof ApiError)) {
        setFormError(errorText("SERVICE_UNAVAILABLE"));
        return;
      }
      // A code that stopped working meanwhile: it goes, its error stays under the field.
      if (PROMO_ERRORS.includes(error.code)) {
        discounts.removePromo(error.code);
      }
      if (error.code === "PRICE_CHANGED") {
        await queryClient.invalidateQueries({
          queryKey: ["checkout", "quote"],
        });
      }
      if (
        error.code === "PRICE_CHANGED" ||
        error.code === "OUT_OF_STOCK" ||
        error.code === "PRODUCT_UNAVAILABLE"
      ) {
        await queryClient.invalidateQueries({ queryKey: cartQueryKey });
        if (error.code !== "PRICE_CHANGED") {
          await navigate("/cart");
          return;
        }
      }
      const fieldErrors = error.fields as FieldErrors;
      const firstField = Object.keys(fieldErrors)[0];
      if (firstField !== undefined) showErrors(fieldErrors);
      setFormError(errorText(error.code));
    }
  };

  return (
    <section className={css.page} aria-labelledby="checkout-title">
      <CheckoutHead />
      <div className={css.layout}>
        <div className={css.steps} ref={stepsRef}>
          <Step
            index={0}
            open={steps.open.has(0)}
            done={stepDone(0, values, steps)}
            onToggle={toggle}
            summary={contactSummary(values)}
          >
            <FieldGrid two>
              <RecipientFields
                values={values}
                errors={errors}
                update={update}
              />
              <TextField
                label={t.email}
                value={values.email}
                error={errors.email}
                type="email"
                autoComplete="email"
                onChange={(email) => update({ email })}
              />
            </FieldGrid>
            <button
              type="button"
              className={`${styles.primary} ${css.stepButton}`}
              onClick={() => next(0, contactErrors(values))}
            >
              {t.next}
            </button>
          </Step>
          <Step
            index={1}
            open={steps.open.has(1)}
            done={stepDone(1, values, steps)}
            onToggle={toggle}
            summary={deliveryText(values)}
          >
            {/* A new key once the saved profile is in: the city field starts from its city. */}
            <DeliveryFields
              key={savedProfile ? "profile" : "typed"}
              values={values}
              errors={errors}
              update={update}
            >
              <p className={styles.notice}>{t.deliveryCost}</p>
              {buyer !== null && (
                <label className={styles.choice}>
                  <input
                    type="checkbox"
                    checked={saveProfile}
                    onChange={(event) => setSaveChoice(event.target.checked)}
                  />
                  <span>{t.saveDeliveryProfile}</span>
                </label>
              )}
            </DeliveryFields>
            <button
              type="button"
              className={`${styles.primary} ${css.stepButton}`}
              onClick={() => next(1, deliveryErrors(values))}
            >
              {t.next}
            </button>
          </Step>
          <Step
            index={2}
            open={steps.open.has(2)}
            done={stepDone(2, values, steps)}
            onToggle={toggle}
            summary={
              paymentMethod === "COD"
                ? t.payCodSummary
                : payByQr
                  ? t.payQrSummary
                  : t.payCardSummary
            }
          >
            <PaymentStep
              values={{ ...values, paymentMethod, payByQr }}
              update={update}
              methods={methods}
              brandCount={brandCount}
            />
            <button
              type="button"
              className={`${styles.primary} ${css.stepButton}`}
              onClick={() => next(2, {})}
            >
              {t.next}
            </button>
          </Step>
          <Step
            index={3}
            open={steps.open.has(3)}
            done={false}
            onToggle={toggle}
            summary={null}
          >
            <label className={styles.choice}>
              <input
                type="checkbox"
                checked={values.acceptTerms}
                aria-invalid={errors.acceptTerms !== undefined}
                onChange={(event) =>
                  update({ acceptTerms: event.target.checked })
                }
              />
              <span>
                {t.terms}{" "}
                <Link to="/terms" target="_blank" className={styles.link}>
                  {t.termsLink}
                </Link>
              </span>
            </label>
            <FieldError code={errors.acceptTerms} />
            {tailored && (
              <div className={css.tailorWarning} data-tailor-warning="">
                <p id="tailor-warning" className={css.tailorWarningText}>
                  {tailoringTexts.noReturnWarning}
                </p>
                <label className={styles.choice}>
                  <input
                    ref={understoodRef}
                    type="checkbox"
                    required
                    checked={understood}
                    aria-invalid={understoodError && !understood}
                    aria-describedby={
                      understoodError && !understood
                        ? "tailor-warning tailor-understood-error"
                        : "tailor-warning"
                    }
                    data-tailor-understood=""
                    onChange={(event) => {
                      setUnderstood(event.target.checked);
                      if (event.target.checked) setUnderstoodError(false);
                    }}
                  />
                  <span>{tailoringTexts.understand}</span>
                </label>
                {understoodError && !understood && (
                  <p
                    id="tailor-understood-error"
                    className={styles.problem}
                    role="alert"
                  >
                    {tailoringTexts.understandRequired}
                  </p>
                )}
              </div>
            )}
            {paymentMethod === "CARD" && (
              <p className={styles.muted}>{t.reservationNote}</p>
            )}
            {methods.length === 0 && (
              <p className={styles.problem} role="alert">
                {t.noPaymentMethod}
              </p>
            )}
            {formError !== null && (
              <p className={styles.problem} role="alert">
                {formError}
              </p>
            )}
            <button
              type="button"
              className={`${styles.primary} ${css.stepButton}`}
              disabled={submitting || methods.length === 0}
              onClick={() => void submit()}
            >
              {submitting
                ? t.submitting
                : paymentMethod === "COD"
                  ? `${t.submitCod} · ${formatPrice(totalUah)}`
                  : payByQr
                    ? `${t.submitQr} · ${formatPrice(totalUah)}`
                    : `${t.submitCard} · ${formatPrice(totalUah)}`}
            </button>
          </Step>
        </div>
        <OrderSummary
          cart={cart}
          totalUah={totalUah}
          discounts={
            <>
              {platformDiscounts && (
                <PromoField
                  value={promoInput}
                  onChange={setPromoInput}
                  applied={discounts.promoCode}
                  onApply={() => discounts.apply(promoInput)}
                  onRemove={() => {
                    discounts.removePromo();
                    setPromoInput("");
                  }}
                  onScanned={(code) => {
                    setPromoInput(code);
                    discounts.apply(code);
                  }}
                  error={discounts.promoError}
                  applying={discounts.applying}
                />
              )}
              {platformDiscounts && (
                <BonusToggle
                  bonuses={discounts.quote?.bonuses}
                  on={discounts.useBonuses}
                  onToggle={discounts.setUseBonuses}
                />
              )}
              {discounts.quote !== undefined && (
                <DiscountLines quote={discounts.quote} />
              )}
            </>
          }
        />
      </div>
      {qrPayment !== null && (
        <QrPayDialog
          orderNumber={qrPayment.orderNumber}
          amountUah={qrPayment.amountUah}
          redirect={qrPayment.redirect}
        />
      )}
    </section>
  );
}

/** The height animation of a step opening or closing (CheckoutPage.module.css .stepBody). */
const STEP_ANIMATION_MS = 200;

/**
 * One step card. The header is one button across the card (number or ✓, the name, a chevron)
 * that opens and closes it. Closed: the summary under the header when filled in; the fields stay
 * mounted (nothing typed is lost) but inert, so neither Tab nor a screen reader reaches them.
 */
export function Step({
  index,
  open,
  done,
  onToggle,
  summary,
  children,
}: {
  index: number;
  open: boolean;
  done: boolean;
  onToggle: (step: number) => void;
  summary: string | null;
  children: ReactNode;
}) {
  const titleId = useId();
  const bodyId = useId();
  const filled = done && !open;
  const reducedMotion = useReducedMotion() === true;
  // Open and its height animation over: the content may reach out of the card (the city and
  // warehouse lists hang over what is below). Closing clips it again at once.
  const [settled, setSettled] = useState(open);
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    setSettled(open && reducedMotion);
  }
  return (
    <section
      className={`${styles.panel} ${styles.step} ${css.card}`}
      aria-labelledby={titleId}
      data-step={index}
    >
      <h2 id={titleId} className={styles.stepTitle}>
        <button
          type="button"
          className={css.stepToggle}
          aria-expanded={open}
          aria-controls={bodyId}
          data-step-toggle=""
          onClick={() => onToggle(index)}
        >
          <span
            className={styles.stepNumber}
            data-done={filled ? "" : undefined}
            aria-hidden="true"
          >
            {filled ? "✓" : index + 1}
          </span>
          <span className={css.stepName}>
            {STEPS[index]}
            {filled && (
              <span className={css.visuallyHidden}>, {t.stepDone}</span>
            )}
          </span>
          <ChevronIcon />
        </button>
      </h2>
      {filled && summary !== null && <p className={styles.muted}>{summary}</p>}
      <div
        id={bodyId}
        className={css.stepBody}
        data-open={open}
        data-settled={settled ? "" : undefined}
        inert={!open}
        onTransitionEnd={(event) => {
          if (event.target === event.currentTarget && open) setSettled(true);
        }}
      >
        {/* The padding sits on the inner box: the clipped one goes down to 0px. */}
        <div className={css.stepInner}>
          <div className={css.stepContent}>{children}</div>
        </div>
      </div>
    </section>
  );
}

/** ˅ when closed; turned 180° (˄) when open. */
function ChevronIcon() {
  return (
    <svg
      className={css.chevronIcon}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

const ALL_METHODS: readonly PaymentMethod[] = ["CARD", "COD"];

/**
 * «Оплата»: card or cash on delivery. ADR-0033: a method some brand of the cart does not accept
 * is disabled with a note; card payments of several brands are paid one by one.
 */
export function PaymentStep({
  values,
  update,
  methods = ALL_METHODS,
  brandCount = 1,
}: {
  values: CheckoutValues;
  update: (patch: Partial<CheckoutValues>) => void;
  methods?: readonly PaymentMethod[];
  brandCount?: number;
}) {
  return (
    <fieldset className={styles.choices}>
      {(
        [
          ["CARD", false, t.payCard, t.payCardHint, null],
          [
            "CARD",
            true,
            t.payQr,
            t.payQrHint,
            <QrIcon key="qr" className={css.payIcon} />,
          ],
          ["COD", false, t.payCod, t.payCodHint, null],
        ] as const
      )
        // QR: one payment page in one code — an order of several brands pays brand by brand.
        .filter(([, qr]) => !qr || brandCount <= 1)
        .map(([method, qr, label, hint, icon]) => {
          const available = methods.includes(method);
          return (
            <label
              key={qr ? "QR" : method}
              className={styles.choice}
              data-unavailable={!available || undefined}
              data-pay-choice={qr ? "QR" : method}
            >
              <input
                type="radio"
                name="paymentMethod"
                checked={
                  values.paymentMethod === method &&
                  (method === "COD" || values.payByQr === qr)
                }
                disabled={!available}
                onChange={() => update({ paymentMethod: method, payByQr: qr })}
              />
              <span>
                <strong className={icon === null ? undefined : css.payLabel}>
                  {icon}
                  {label}
                </strong>
                <br />
                <span className={styles.muted}>
                  {!available
                    ? t.payUnavailable
                    : method === "CARD" && brandCount > 1
                      ? `${hint} ${t.splitPayments(brandCount)}`
                      : hint}
                </span>
              </span>
            </label>
          );
        })}
    </fieldset>
  );
}

/**
 * «Ваше замовлення»: from --bp-desktop an open sticky column beside the steps; on a phone and a
 * tablet one row above them («Ваше замовлення … сума ▾») that unfolds the items.
 */
export function OrderSummary({
  cart,
  totalUah = cart.totalUah,
  discounts = null,
}: {
  cart: Cart;
  /** The quote's total (with every discount); the cart's sum without a quote. */
  totalUah?: number;
  /** The promo code, the bonuses and the discount lines, above the total. */
  discounts?: ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const bodyId = useId();
  return (
    <aside
      className={`${styles.panel} ${css.card} ${css.summary}`}
      aria-label={t.summary}
    >
      <button
        type="button"
        className={css.summaryToggle}
        aria-expanded={expanded}
        aria-controls={bodyId}
        aria-label={expanded ? t.summaryHide : t.summaryShow}
        onClick={() => setExpanded((open) => !open)}
      >
        <span className={css.summaryTitle}>{t.summary}</span>
        <span className={css.toggleTotal}>
          {formatPrice(totalUah)}
          <span className={css.chevron} aria-hidden="true">
            ▾
          </span>
        </span>
      </button>
      <h2 className={`${css.summaryTitle} ${css.summaryHeading}`}>
        {t.summary}
      </h2>
      <div id={bodyId} className={css.summaryBody} data-expanded={expanded}>
        {/* The order is made of the available lines only; the others stay in the cart. */}
        {availableGroups(cart.groups).map((group) => (
          <div key={group.brandName} className={css.brand}>
            <p className={css.brandName}>{group.brandName}</p>
            {/* The parcel waits for the sewing: «Пошиття 7–14 днів, потім доставка». */}
            {parcelLeadTime(group.items) !== null && (
              <p className={css.note} data-parcel-lead-time="">
                {tailoringTexts.parcelLeadTime(
                  parcelLeadTime(group.items)!.min,
                  parcelLeadTime(group.items)!.max,
                )}
              </p>
            )}
            <ul className={css.items}>
              {group.items.map((item) => (
                <li key={item.variantId} className={css.item}>
                  {item.photoUrl ? (
                    <img
                      className={css.photo}
                      src={item.photoUrl}
                      alt=""
                      loading="lazy"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <span className={css.photo} aria-hidden="true" />
                  )}
                  <div className={css.itemBody}>
                    <p className={css.itemName}>{item.name}</p>
                    <p className={css.itemMeta}>
                      {lineSize(item)} × {item.quantity}
                    </p>
                  </div>
                  <p className={css.itemPrice}>
                    {formatPrice(item.lineTotalUah)}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        ))}
        {discounts}
        <p className={css.totalRow}>
          <span>{cartTexts.total}</span>
          <span>{formatPrice(totalUah)}</span>
        </p>
        <p className={css.note}>{cartTexts.delivery}</p>
      </div>
    </aside>
  );
}

/** The size of a summary line: «M», or «Під мірки» for a line sewn to measure. */
function lineSize(item: CartLine): string {
  return item.tailored === true ? tailoringTexts.cartSize : sizeName(item.size);
}

/** «Анастасія Шкаровська · +380 67 123 45 67 · name@mail.com». */
function contactSummary(values: CheckoutValues): string {
  return [
    `${values.firstName.trim()} ${values.lastName.trim()}`,
    values.phone,
    values.email.trim(),
  ].join(" · ");
}
