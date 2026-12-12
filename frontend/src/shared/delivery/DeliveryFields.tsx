import { useQuery } from "@tanstack/react-query";
import { commonTexts } from "../messages";
import { useEffect, useId, useState, type ReactNode } from "react";
import type { DeliveryMethod } from "../../api/types";
import styles from "../cart/shop.module.css";
import { checkoutTexts as t, errorText } from "../messages";
import { Combobox } from "./Combobox";
import { searchWarehouses } from "./npApi";
import { npCitiesQuery, usePopularCities } from "./npCities";
import {
  cityPatch,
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
  const courier = values.deliveryMethod === "NP_COURIER";
  const type =
    values.deliveryMethod === "NP_POSTOMAT" ? "POSTOMAT" : "WAREHOUSE";
  // The texts in the two fields; the chosen city / warehouse is in `values`.
  const [cityQuery, setCityQuery] = useState(values.cityName);
  const [placeQuery, setPlaceQuery] = useState(values.warehouseName);
  // Asked only once a list has been opened.
  const [cityOpened, setCityOpened] = useState(false);
  const [placeOpened, setPlaceOpened] = useState(false);

  const cityTyped = cityQuery.trim();
  const city = useDebounced(cityTyped, 300);
  const searching = cityTyped.length >= 2;
  const popular = usePopularCities(cityOpened && !searching);
  const cities = useQuery({
    ...npCitiesQuery(city),
    enabled: searching && city.length >= 2,
    staleTime: 60_000,
  });

  // A chosen warehouse in the field: the whole list of the city on focus, not just it.
  const placeChosen =
    values.warehouseRef !== "" && placeQuery === values.warehouseName;
  const placeTyped = placeChosen ? "" : placeQuery.trim();
  const place = useDebounced(placeTyped, 300);
  const places = useQuery({
    queryKey: ["np-warehouses", values.cityRef, type, place],
    queryFn: () => searchWarehouses(values.cityRef, type, place),
    enabled: placeOpened && values.cityRef !== "" && !courier,
    staleTime: 60_000,
  });

  const cityList = searching
    ? {
        items: cities.data?.items.slice(0, CITY_LIMIT) ?? [],
        status:
          city !== cityTyped || cities.isPending
            ? ("loading" as const)
            : cities.isError
              ? ("error" as const)
              : ("ready" as const),
        mock: cities.data?.mock === true,
        retry: () => void cities.refetch(),
      }
    : {
        items: popular.cities,
        status: popular.status,
        mock: popular.mock,
        retry: popular.retry,
      };
  const placeItems = places.data?.items.slice(0, WAREHOUSE_LIMIT) ?? [];

  const pickCity = (ref: string) => {
    const chosen = cityList.items.find((c) => c.ref === ref);
    if (chosen === undefined) return;
    setCityQuery(chosen.name);
    setPlaceQuery("");
    update(cityPatch(chosen));
  };

  return (
    <div className={css.fields}>
      <fieldset className={styles.choices}>
        {DELIVERY_METHODS.map((method) => (
          <label key={method.value} className={styles.choice}>
            <input
              type="radio"
              name="deliveryMethod"
              checked={values.deliveryMethod === method.value}
              onChange={() => {
                setPlaceQuery("");
                update({
                  deliveryMethod: method.value,
                  warehouseRef: "",
                  warehouseName: "",
                });
              }}
            />
            <span>{method.label}</span>
          </label>
        ))}
      </fieldset>

      <Combobox
        label={t.city}
        name="np-settlement-search"
        value={cityQuery}
        placeholder={t.cityPlaceholder}
        error={errors.cityRef !== undefined ? t.cityNotChosen : undefined}
        heading={searching ? undefined : t.popularCities}
        options={cityList.items.map((c) => ({
          key: c.ref,
          label: c.name,
          meta: c.area ? commonTexts.region(c.area) : "",
        }))}
        status={cityList.status}
        query={searching ? cityTyped : ""}
        footer={cityList.mock ? t.mockData : undefined}
        onOpen={() => setCityOpened(true)}
        onInputChange={(text) => {
          setCityQuery(text);
          setPlaceQuery("");
          // Typed, not chosen: no city until one is picked from the list.
          update({
            cityRef: "",
            cityName: "",
            warehouseRef: "",
            warehouseName: "",
          });
        }}
        onPick={(option) => pickCity(option.key)}
        onRetry={cityList.retry}
      />

      {values.cityRef !== "" && !courier && (
        <Combobox
          label={type === "POSTOMAT" ? t.postomat : t.warehouse}
          name="np-branch-search"
          value={placeQuery}
          placeholder={t.warehousePlaceholder}
          error={
            errors.warehouseRef === undefined
              ? undefined
              : type === "POSTOMAT"
                ? t.postomatNotChosen
                : t.warehouseNotChosen
          }
          options={placeItems.map((w) => ({ key: w.ref, label: w.name }))}
          status={
            place !== placeTyped || places.isPending
              ? "loading"
              : places.isError
                ? "error"
                : "ready"
          }
          query={placeTyped}
          footer={places.data?.mock ? t.mockData : undefined}
          onOpen={() => setPlaceOpened(true)}
          onInputChange={(text) => {
            setPlaceQuery(text);
            update({ warehouseRef: "", warehouseName: "" });
          }}
          onPick={(option) => {
            setPlaceQuery(option.label);
            update({ warehouseRef: option.key, warehouseName: option.label });
          }}
          onRetry={() => void places.refetch()}
        />
      )}
      {courier && (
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

/** Up to ~20 cities while typing, the first ~30 warehouses of a city. */
const CITY_LIMIT = 20;
const WAREHOUSE_LIMIT = 30;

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

function useDebounced(value: string, delayMs: number): string {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}
