import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { test as setup, type APIRequestContext } from "@playwright/test";
import { AUTH_DIR } from "./paths";

/**
 * Test accounts of the mobile audit: one buyer and one brand in the local dev database. Nothing
 * is written in the code: on the first run they are registered with a random email and password,
 * kept in e2e/.auth/accounts.json (git-ignored, local only) and logged in again on later runs.
 * The sessions go to e2e/.auth/<buyer|brand>.json (Playwright storage state).
 */
type Accounts = {
  buyer: { name: string; login: string; password: string };
  brand: { brandName: string; email: string; password: string };
};

function accounts(): Accounts {
  const file = AUTH_DIR + "accounts.json";
  if (existsSync(file))
    return JSON.parse(readFileSync(file, "utf8")) as Accounts;
  const tag = randomBytes(4).toString("hex");
  const created: Accounts = {
    buyer: {
      name: "Тест",
      login: `e2e-buyer-${tag}@fulla.example`,
      password: randomBytes(12).toString("base64url"),
    },
    brand: {
      brandName: `E2E Mobile ${tag}`,
      email: `e2e-brand-${tag}@fulla.example`,
      password: randomBytes(12).toString("base64url"),
    },
  };
  mkdirSync(AUTH_DIR, { recursive: true });
  writeFileSync(file, JSON.stringify(created, null, 2));
  return created;
}

/** POST with the CSRF token of the session (XSRF-TOKEN cookie → X-XSRF-TOKEN header). */
async function post(request: APIRequestContext, url: string, data: unknown) {
  await request.get("/api/session");
  const state = await request.storageState();
  const token = state.cookies.find((c) => c.name === "XSRF-TOKEN")?.value ?? "";
  return request.post(url, { data, headers: { "X-XSRF-TOKEN": token } });
}

setup("buyer session (with one item in the cart)", async ({ request }) => {
  const { buyer } = accounts();
  let answer = await post(request, "/api/buyer/login", buyer);
  if (answer.status() === 401) {
    answer = await post(request, "/api/buyer/register", buyer);
  }
  if (!answer.ok()) throw new Error(`buyer login: ${answer.status()}`);

  // A cart with one item, so /cart and /checkout show their forms, not the empty state.
  const cart = (await (await request.get("/api/cart")).json()) as {
    itemCount?: number;
  };
  if (!cart.itemCount) {
    const feed = (await (await request.get("/api/feed")).json()) as {
      items: { id: string }[];
    };
    for (const item of feed.items.slice(0, 10)) {
      const v = (await (
        await request.get(`/api/products/${item.id}/variants`)
      ).json()) as {
        purchasable?: boolean;
        variants?: { id: string; available: boolean }[];
      };
      const variant = v.variants?.find((x) => x.available);
      if (v.purchasable && variant) {
        await post(request, "/api/cart/items", {
          variantId: variant.id,
          quantity: 1,
        });
        break;
      }
    }
  }
  await request.storageState({ path: AUTH_DIR + "buyer.json" });
});

setup("brand session", async ({ request }) => {
  const { brand } = accounts();
  let answer = await post(request, "/api/brand/login", brand);
  if (answer.status() === 401) {
    answer = await post(request, "/api/brand/register", {
      contactName: "Тест",
      name: brand.brandName,
      websiteUrl: "https://e2e-brand.example",
      email: brand.email,
      password: brand.password,
    });
  }
  if (!answer.ok()) throw new Error(`brand login: ${answer.status()}`);
  await request.storageState({ path: AUTH_DIR + "brand.json" });
});
