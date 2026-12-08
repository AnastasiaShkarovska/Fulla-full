import { apiGet } from "../../api/client";
import type { Found, NpCity, NpWarehouse } from "../../api/types";

/** The Nova Poshta search (ADR-0029): cities, then a city's warehouses or postomats. */

export function searchCities(q: string): Promise<Found<NpCity>> {
  return apiGet<Found<NpCity>>(
    `/api/delivery/cities?${new URLSearchParams({ q }).toString()}`,
  );
}

export function searchWarehouses(
  cityRef: string,
  type: "WAREHOUSE" | "POSTOMAT",
  q: string,
): Promise<Found<NpWarehouse>> {
  return apiGet<Found<NpWarehouse>>(
    `/api/delivery/warehouses?${new URLSearchParams({ cityRef, type, q }).toString()}`,
  );
}
