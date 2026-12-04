import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { ApiError } from "../../api/client";
import type { Cart, DeliveryMethod } from "../../api/types";
import { useAppConfig } from "../../shared/appConfig";
import { useBuyerSession } from "../../shared/buyerSession";
import { cartQueryKey, useCart } from "../../shared/cart/cartApi";
import { sizeName } from "../../shared/cart/cartView";
import styles from "../../shared/cart/shop.module.css";
import css from "./CheckoutPage.module.css";
import { useDocumentTitle } from "../../shared/documentTitle";
import {
  cartTexts,
  checkoutTexts as t,
  errorText,
} from "../../shared/messages.uk";
import { NotFoundPage } from "../../shared/NotFoundPage";
import { formatPrice } from "../../shared/price";
import { goToPayment, placeOrder, searchCities, searchWarehouses } from "./api";
import {
  confirmErrors,
  contactErrors,
  deliveryErrors,
  EMPTY_CHECKOUT,
  formatPhone,
  prefillFromBuyer,
  stepOf,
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
      <section className={css.page}>
        <h1 className={css.title}>{t.title}</h1>
        <p>{t.emptyCart}</p>
        <Link to="/cart" className={styles.secondary}>
          {t.backToCart}
        </Link>
      </section>
    );
  }
  return <CheckoutForm cart={cart.data} />;
}

function CheckoutForm({ cart }: { cart: Cart }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { buyer } = useBuyerSession();
  const [values, setValues] = useState<CheckoutValues>(EMPTY_CHECKOUT);
  const [step, setStep] = useState(0);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [prefilled, setPrefilled] = useState(false);

  // The profile arrives after the first render: fill in what the buyer has not typed.
  if (!prefilled && buyer !== null) {
    setPrefilled(true);
    setValues((current) => prefillFromBuyer(current, buyer));
  }

  const update = (patch: Partial<CheckoutValues>) => {
    setValues((current) => ({ ...current, ...patch }));
    setErrors((current) => {
      const next = { ...current };
      for (const key of Object.keys(patch)) {
        delete next[key as keyof CheckoutValues];
      }
      return next;
    });
  };

  const next = (found: FieldErrors) => {
    setErrors(found);
    if (Object.keys(found).length === 0) setStep((s) => s + 1);
  };

  const submit = async () => {
    const found = confirmErrors(values);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setSubmitting(true);
    setFormError(null);
    try {
      const placed = await placeOrder(toRequest(values, cart.totalUah));
      queryClient.removeQueries({ queryKey: cartQueryKey });
      if (placed.payment !== undefined) {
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
      if (firstField !== undefined) {
        setErrors(fieldErrors);
        setStep(stepOf(firstField));
      }
      setFormError(errorText(error.code));
    }
  };

  return (
    <section className={css.page} aria-labelledby="checkout-title">
      <h1 id="checkout-title" className={css.title}>
        {t.title}
      </h1>
      <div className={css.layout}>
        <div className={css.steps}>
          <Step
            index={0}
            current={step}
            onEdit={setStep}
            summary={contactSummary(values)}
          >
            <ContactsStep values={values} errors={errors} update={update} />
            <button
              type="button"
              className={`${styles.primary} ${css.stepButton}`}
              onClick={() => next(contactErrors(values))}
            >
              {t.next}
            </button>
          </Step>
          <Step
            index={1}
            current={step}
            onEdit={setStep}
            summary={deliverySummary(values)}
          >
            <DeliveryStep values={values} errors={errors} update={update} />
            <button
              type="button"
              className={`${styles.primary} ${css.stepButton}`}
              onClick={() => next(deliveryErrors(values))}
            >
              {t.next}
            </button>
          </Step>
          <Step
            index={2}
            current={step}
            onEdit={setStep}
            summary={values.paymentMethod === "CARD" ? t.payCard : t.payCod}
          >
            <PaymentStep values={values} update={update} />
            <button
              type="button"
              className={`${styles.primary} ${css.stepButton}`}
              onClick={() => next({})}
            >
              {t.next}
            </button>
          </Step>
          <Step index={3} current={step} onEdit={setStep} summary={null}>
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
            {values.paymentMethod === "CARD" && (
              <p className={styles.muted}>{t.reservationNote}</p>
            )}
            {formError !== null && (
              <p className={styles.problem} role="alert">
                {formError}
              </p>
            )}
            <button
              type="button"
              className={`${styles.primary} ${css.stepButton}`}
              disabled={submitting}
              onClick={() => void submit()}
            >
              {submitting
                ? t.submitting
                : values.paymentMethod === "CARD"
                  ? `${t.submitCard} · ${formatPrice(cart.totalUah)}`
                  : `${t.submitCod} · ${formatPrice(cart.totalUah)}`}
            </button>
          </Step>
        </div>
        <OrderSummary cart={cart} />
      </div>
    </section>
  );
}

function Step({
  index,
  current,
  onEdit,
  summary,
  children,
}: {
  index: number;
  current: number;
  onEdit: (step: number) => void;
  summary: string | null;
  children: ReactNode;
}) {
  const titleId = useId();
  const done = index < current;
  return (
    <section
      className={`${styles.panel} ${styles.step} ${css.card}`}
      aria-labelledby={titleId}
    >
      <div className={styles.panelHead}>
        <h2 id={titleId} className={styles.stepTitle}>
          <span className={styles.stepNumber} aria-hidden="true">
            {index + 1}
          </span>
          {STEPS[index]}
        </h2>
        {done && (
          <button
            type="button"
            className={styles.textButton}
            onClick={() => onEdit(index)}
          >
            {t.edit}
          </button>
        )}
      </div>
      {done && summary !== null && <p className={styles.muted}>{summary}</p>}
      {index === current && children}
    </section>
  );
}

type StepProps = {
  values: CheckoutValues;
  errors: FieldErrors;
  update: (patch: Partial<CheckoutValues>) => void;
};

function ContactsStep({ values, errors, update }: StepProps) {
  return (
    <div className={`${css.fields} ${css.fieldsTwo}`}>
      <TextField
        label={t.firstName}
        value={values.firstName}
        error={errors.firstName}
        autoComplete="given-name"
        onChange={(firstName) => update({ firstName })}
      />
      <TextField
        label={t.lastName}
        value={values.lastName}
        error={errors.lastName}
        autoComplete="family-name"
        onChange={(lastName) => update({ lastName })}
      />
      <TextField
        label={t.phone}
        value={values.phone}
        error={errors.phone}
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        onChange={(phone) => update({ phone: formatPhone(phone) })}
      />
      <TextField
        label={t.email}
        value={values.email}
        error={errors.email}
        type="email"
        autoComplete="email"
        onChange={(email) => update({ email })}
      />
    </div>
  );
}

const METHODS: { value: DeliveryMethod; label: string }[] = [
  { value: "NP_WAREHOUSE", label: t.npWarehouse },
  { value: "NP_POSTOMAT", label: t.npPostomat },
  { value: "NP_COURIER", label: t.npCourier },
];

function DeliveryStep({ values, errors, update }: StepProps) {
  const [cityQuery, setCityQuery] = useState(values.cityName);
  const [placeQuery, setPlaceQuery] = useState("");
  const city = useDebounced(cityQuery.trim(), 300);
  const place = useDebounced(placeQuery.trim(), 300);
  const type =
    values.deliveryMethod === "NP_POSTOMAT" ? "POSTOMAT" : "WAREHOUSE";
  const cityChosen = values.cityRef !== "" && cityQuery === values.cityName;

  const cities = useQuery({
    queryKey: ["np-cities", city],
    queryFn: () => searchCities(city),
    enabled: city.length >= 2 && !cityChosen,
    staleTime: 60_000,
  });
  const places = useQuery({
    queryKey: ["np-warehouses", values.cityRef, type, place],
    queryFn: () => searchWarehouses(values.cityRef, type, place),
    enabled: values.cityRef !== "" && values.deliveryMethod !== "NP_COURIER",
    staleTime: 60_000,
  });

  return (
    <div className={css.fields}>
      <fieldset className={styles.choices}>
        {METHODS.map((method) => (
          <label key={method.value} className={styles.choice}>
            <input
              type="radio"
              name="deliveryMethod"
              checked={values.deliveryMethod === method.value}
              onChange={() =>
                update({
                  deliveryMethod: method.value,
                  warehouseRef: "",
                  warehouseName: "",
                })
              }
            />
            <span>{method.label}</span>
          </label>
        ))}
      </fieldset>

      <TextField
        label={t.city}
        value={cityQuery}
        placeholder={t.cityPlaceholder}
        error={errors.cityRef}
        autoComplete="address-level2"
        onChange={(value) => {
          setCityQuery(value);
          update({
            cityRef: "",
            cityName: "",
            warehouseRef: "",
            warehouseName: "",
          });
        }}
      />
      {!cityChosen && cities.data !== undefined && (
        <Suggestions
          items={cities.data.items.map((c) => ({
            key: c.ref,
            label: c.area ? `${c.name} (${c.area} обл.)` : c.name,
            pick: () => {
              setCityQuery(c.name);
              update({ cityRef: c.ref, cityName: c.name });
            },
          }))}
          mock={cities.data.mock}
        />
      )}
      {cities.isError && <FieldError code="SERVICE_UNAVAILABLE" />}

      {values.cityRef !== "" && values.deliveryMethod !== "NP_COURIER" && (
        <>
          {values.warehouseRef !== "" ? (
            <p className={styles.notice}>
              {values.warehouseName}{" "}
              <button
                type="button"
                className={styles.textButton}
                onClick={() => update({ warehouseRef: "", warehouseName: "" })}
              >
                {t.edit}
              </button>
            </p>
          ) : (
            <>
              <TextField
                label={type === "POSTOMAT" ? t.postomat : t.warehouse}
                value={placeQuery}
                placeholder={t.warehousePlaceholder}
                error={errors.warehouseRef}
                onChange={setPlaceQuery}
              />
              {places.data !== undefined && (
                <Suggestions
                  items={places.data.items.map((w) => ({
                    key: w.ref,
                    label: w.name,
                    pick: () =>
                      update({ warehouseRef: w.ref, warehouseName: w.name }),
                  }))}
                  mock={places.data.mock}
                />
              )}
              {places.isError && <FieldError code="SERVICE_UNAVAILABLE" />}
            </>
          )}
        </>
      )}
      {values.deliveryMethod === "NP_COURIER" && (
        <TextField
          label={t.address}
          value={values.address}
          error={errors.address}
          autoComplete="street-address"
          onChange={(address) => update({ address })}
        />
      )}
      <p className={styles.notice}>{t.deliveryCost}</p>
    </div>
  );
}

function PaymentStep({ values, update }: Pick<StepProps, "values" | "update">) {
  return (
    <fieldset className={styles.choices}>
      {(
        [
          ["CARD", t.payCard, t.payCardHint],
          ["COD", t.payCod, t.payCodHint],
        ] as const
      ).map(([method, label, hint]) => (
        <label key={method} className={styles.choice}>
          <input
            type="radio"
            name="paymentMethod"
            checked={values.paymentMethod === method}
            onChange={() => update({ paymentMethod: method })}
          />
          <span>
            <strong>{label}</strong>
            <br />
            <span className={styles.muted}>{hint}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

/**
 * «Ваше замовлення»: from --bp-desktop an open sticky column beside the steps; on a phone and a
 * tablet one row above them («Ваше замовлення … сума ▾») that unfolds the items.
 */
function OrderSummary({ cart }: { cart: Cart }) {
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
          {formatPrice(cart.totalUah)}
          <span className={css.chevron} aria-hidden="true">
            ▾
          </span>
        </span>
      </button>
      <h2 className={`${css.summaryTitle} ${css.summaryHeading}`}>
        {t.summary}
      </h2>
      <div id={bodyId} className={css.summaryBody} data-expanded={expanded}>
        {cart.groups.map((group) => (
          <div key={group.brandName} className={css.brand}>
            <p className={css.brandName}>{group.brandName}</p>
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
                      {sizeName(item.size)} × {item.quantity}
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
        <p className={css.totalRow}>
          <span>{cartTexts.total}</span>
          <span>{formatPrice(cart.totalUah)}</span>
        </p>
        <p className={css.note}>{cartTexts.delivery}</p>
      </div>
    </aside>
  );
}

function TextField({
  label,
  value,
  error,
  onChange,
  type = "text",
  inputMode,
  autoComplete,
  placeholder,
}: {
  label: string;
  value: string;
  error: string | undefined;
  onChange: (value: string) => void;
  type?: string;
  inputMode?: "tel" | "email" | "text";
  autoComplete?: string;
  placeholder?: string;
}) {
  const id = useId();
  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.label}>
        {label}
      </label>
      <input
        id={id}
        className={`${styles.input} ${css.input}`}
        type={type}
        inputMode={inputMode}
        autoComplete={autoComplete}
        placeholder={placeholder}
        value={value}
        aria-invalid={error !== undefined}
        aria-describedby={error !== undefined ? `${id}-error` : undefined}
        onChange={(event) => onChange(event.target.value)}
      />
      {error !== undefined && (
        <p id={`${id}-error`} className={styles.fieldError}>
          {errorText(error)}
        </p>
      )}
    </div>
  );
}

function FieldError({ code }: { code: string | undefined }) {
  if (code === undefined) return null;
  return <p className={styles.fieldError}>{errorText(code)}</p>;
}

function Suggestions({
  items,
  mock,
}: {
  items: { key: string; label: string; pick: () => void }[];
  mock: boolean;
}) {
  return (
    <>
      <ul className={styles.suggestions}>
        {items.length === 0 && (
          <li className={styles.muted}>{t.nothingFound}</li>
        )}
        {items.map((item) => (
          <li key={item.key}>
            <button type="button" onClick={item.pick}>
              {item.label}
            </button>
          </li>
        ))}
      </ul>
      {mock && <p className={styles.muted}>{t.mockData}</p>}
    </>
  );
}

function useDebounced(value: string, delayMs: number): string {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

function contactSummary(values: CheckoutValues): string {
  return `${values.firstName} ${values.lastName}, ${values.phone}, ${values.email}`;
}

function deliverySummary(values: CheckoutValues): string {
  const method =
    METHODS.find((m) => m.value === values.deliveryMethod)?.label ?? "";
  const target =
    values.deliveryMethod === "NP_COURIER"
      ? values.address
      : values.warehouseName;
  return `${method}: ${values.cityName}, ${target}`;
}
