import { useQuery } from "@tanstack/react-query";
import { useEffect, useId, useState, type ReactNode } from "react";
import type { DeliveryMethod } from "../../api/types";
import styles from "../cart/shop.module.css";
import { checkoutTexts as t, errorText } from "../messages.uk";
import { searchCities, searchWarehouses } from "./npApi";
import {
  formatPhone,
  type DeliveryFieldErrors,
  type DeliveryValues,
} from "./deliveryForm";
import css from "./DeliveryFields.module.css";

/**
 * The recipient and Nova Poshta delivery fields: the same on /checkout (ADR-0029) and in
 * «Дані для доставки» on /account. The form owns the values; `update` gets only the fields
 * that changed.
 */
export type DeliveryFieldsProps = {
  values: DeliveryValues;
  errors: DeliveryFieldErrors;
  update: (patch: Partial<DeliveryValues>) => void;
};

export const DELIVERY_METHODS: { value: DeliveryMethod; label: string }[] = [
  { value: "NP_WAREHOUSE", label: t.npWarehouse },
  { value: "NP_POSTOMAT", label: t.npPostomat },
  { value: "NP_COURIER", label: t.npCourier },
];

/** One column of fields; `two` = two in a row from 768px. */
export function FieldGrid({
  two = false,
  children,
}: {
  two?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={two ? `${css.fields} ${css.fieldsTwo}` : css.fields}>
      {children}
    </div>
  );
}

/** Імʼя, Прізвище, Телефон (with the «+380» mask): put inside a FieldGrid. */
export function RecipientFields({
  values,
  errors,
  update,
}: DeliveryFieldsProps) {
  return (
    <>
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
    </>
  );
}

/**
 * The method (warehouse, postomat, courier), the city from the Nova Poshta search, then a
 * warehouse / postomat from its search or the courier's address.
 */
export function DeliveryFields({
  values,
  errors,
  update,
  children,
}: DeliveryFieldsProps & { children?: ReactNode }) {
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
        {DELIVERY_METHODS.map((method) => (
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
      {children}
    </div>
  );
}

/** A labelled text field with its error under it (aria-describedby). */
export function TextField({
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

export function FieldError({ code }: { code: string | undefined }) {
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
