import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { ApiError } from "../../api/client";
import type {
  AppConfig,
  Cart,
  CartLine,
  FeedCard,
  PublicVariants,
} from "../../api/types";
import { CartLineMarkup } from "../../features/cart/CartPage";
import {
  CheckoutPage,
  OrderSummary,
} from "../../features/checkout/CheckoutPage";
import { MeasurementsSection } from "../../features/account/MeasurementsAccountBlock";
import {
  TailoringFormView,
  tailoringErrors,
  toSettings,
} from "../../features/cabinet-products/TailoringEditor";
import { appConfigQueryKey } from "../appConfig";
import { cartQueryKey } from "../cart/cartApi";
import { cartChoiceOf, type CartChoiceDeps } from "../cart/AddToCart";
import { unavailableText } from "../cart/cartView";
import { tailoringTexts as t } from "../messages";
import { ProductCardBack } from "../ProductCard/ProductCardBack";
import { sessionQueryKey } from "../session";
import { hasTailored, parcelLeadTime } from "./checkoutTailoring";
import { MeasureGuideContent } from "./MeasureGuide";
import {
  MEASUREMENTS,
  measurementError,
  measurementErrors,
  measurementSummary,
  orderedKeys,
  parseCm,
  toValues,
} from "./measurements";
import { MeasurementsForm } from "./MeasurementsForm";
import { OrderItemMeasurements } from "./OrderItemMeasurements";
import { TailoringPanelBody, tailoringTitle } from "./TailoringPanel";

// «Пошиття під мірки покупця» (api.md §2.8).

const card: FeedCard = {
  id: "p1",
  name: "Штани",
  brandName: "Lileya",
  priceUah: 2400,
  photoUrl: "https://img.example/p.jpg",
  productUrl: "https://brand.example/p",
  sizes: [
    { label: "S", available: true },
    { label: "M", available: true },
  ],
} as FeedCard;

const sized: PublicVariants = {
  productId: "p1",
  purchasable: true,
  variants: [
    { id: "vS", size: "S", color: "", available: true },
    { id: "vM", size: "M", color: "", available: true },
  ],
};

const tailoring = {
  variantId: "vT",
  surchargeUah: 500,
  leadTimeMinDays: 7,
  leadTimeMaxDays: 14,
  requiredMeasurements: ["waist", "hips", "inseam"] as const,
};

function renderBack(variants: PublicVariants): string {
  const client = new QueryClient();
  const config: AppConfig = { checkoutEnabled: true };
  client.setQueryData(appConfigQueryKey, config);
  client.setQueryData(["variants", "p1"], variants);
  return renderToString(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <ProductCardBack card={card} layout="full" />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("the one list of measurements", () => {
  it("is the server's: seven keys in cm with their ranges", () => {
    expect(MEASUREMENTS).toEqual([
      { key: "height", min: 120, max: 220 },
      { key: "chest", min: 60, max: 160 },
      { key: "waist", min: 50, max: 150 },
      { key: "hips", min: 60, max: 170 },
      { key: "sleeve", min: 40, max: 80 },
      { key: "inseam", min: 50, max: 100 },
      { key: "shoulders", min: 30, max: 60 },
    ]);
    expect(orderedKeys(["inseam", "waist", "hips"])).toEqual([
      "waist",
      "hips",
      "inseam",
    ]);
  });

  it("checks ranges, numbers and half centimetres", () => {
    expect(parseCm("88,5")).toBe(88.5);
    expect(parseCm("abc")).toBeNull();
    expect(measurementError("waist", "", true)).toBe(t.required);
    expect(measurementError("waist", "", false)).toBeNull();
    expect(measurementError("waist", "49", true)).toBe(t.outOfRange(50, 150));
    expect(measurementError("waist", "151", true)).toBe(t.outOfRange(50, 150));
    expect(measurementError("waist", "50", true)).toBeNull();
    expect(measurementError("waist", "150", true)).toBeNull();
    expect(measurementError("hips", "94.5", true)).toBeNull();
    expect(measurementError("hips", "94.3", true)).toBe(t.halfStep);
    expect(measurementError("height", "1,80", true)).toBe(
      t.outOfRange(120, 220),
    );
    const errors = measurementErrors(
      ["waist", "hips"],
      { waist: "68" },
      "x".repeat(501),
    );
    expect(errors).toEqual({ hips: t.required, comment: t.commentTooLong });
    expect(toValues(["waist", "hips"], { waist: "68", hips: "94,5" })).toEqual({
      waist: 68,
      hips: 94.5,
    });
  });

  it("sums a line up in short: «Груди 88 · Талія 68 · Стегна 94»", () => {
    expect(measurementSummary({ hips: 94, chest: 88, waist: 68 })).toBe(
      "Груди 88 · Талія 68 · Стегна 94",
    );
    expect(measurementSummary({ hips: 94.5 })).toBe("Стегна 94,5");
  });
});

describe("«Під мої мірки» on the card", () => {
  it("is the last tile of «ОБЕРІТЬ РОЗМІР» only while the brand sews the card", () => {
    const without = renderBack(sized);
    expect(without).not.toContain("data-tailor-tile");
    expect(without).not.toContain(t.tile);

    const html = renderBack({
      ...sized,
      tailoring: {
        ...tailoring,
        requiredMeasurements: [...tailoring.requiredMeasurements],
      },
    });
    expect(html).toContain(t.tile);
    // in the size group, after the sizes, a toggle like them
    const group =
      /<div[^>]*role="group"[^>]*>([\s\S]*?)<\/div>/.exec(html)?.[1] ?? "";
    expect(group).toContain("data-tailor-tile");
    expect(group.indexOf(">M<")).toBeLessThan(
      group.indexOf("data-tailor-tile"),
    );
    expect(html).toMatch(
      /aria-pressed="false"[^>]*aria-label="Пошити під мої мірки"/,
    );
    // the panel opens only once it is chosen
    expect(html).not.toContain("data-tailor-panel");
  });

  it("shows the row even for a card with one size", () => {
    const one: PublicVariants = {
      ...sized,
      variants: [sized.variants[0]!],
      tailoring: { ...tailoring, requiredMeasurements: ["waist"] },
    };
    expect(renderBack(one)).toContain("data-tailor-tile");
    expect(renderBack({ ...one, tailoring: undefined })).not.toContain(
      "data-tailor-tile",
    );
  });

  it("chosen, it needs no size: «Додати в кошик» goes to the panel, not the size window", () => {
    let chosen: string | null = null;
    let picker = false;
    const deps = (chosenId: string | null): CartChoiceDeps => ({
      variants: sized.variants,
      chosenId,
      message: null,
      picker: { open: false, pendingId: null, error: null },
      pending: false,
      mutate: () => {
        throw new Error("no size is added");
      },
      setChosenId: (id) => (chosen = id),
      setMessage: () => {},
      setPicker: (p) => (picker = p.open),
      tailoring: { ...tailoring, requiredMeasurements: ["waist"] },
    });
    const choice = cartChoiceOf(deps("vT"));
    expect(choice.tailorSelected).toBe(true);
    expect(choice.selected).toBeNull();
    choice.submit();
    expect(picker).toBe(false);
    // a size chosen again: the tile is off
    expect(cartChoiceOf(deps("vS")).tailorSelected).toBe(false);
    void chosen;
  });

  it("the panel: its title, «Як правильно виміряти», only the required fields with labels", () => {
    const html = renderToString(
      <TailoringPanelBody
        tailoring={{ ...tailoring, requiredMeasurements: ["inseam", "waist"] }}
        saved={undefined}
        isBuyer={false}
        pending={false}
        onSubmit={() => {}}
      />,
    );
    expect(tailoringTitle({ ...tailoring, requiredMeasurements: [] })).toBe(
      "Пошиття під твої мірки · +500 грн · 7–14 днів",
    );
    expect(html).toContain(t.howToMeasure);
    expect(html).toContain(t.labels.waist);
    expect(html).toContain(t.labels.inseam);
    expect(html).not.toContain(t.labels.chest);
    expect(html).toContain(t.range(50, 150));
    expect(html).toMatch(/<label[^>]*for="[^"]*-waist"/);
    expect(html).toContain('inputMode="decimal"');
    expect(html).toContain(t.comment);
    // a guest is not offered to save them
    expect(html).not.toContain(t.saveToProfile);
    expect(html).toContain(t.add);
  });

  it("puts in the saved measurements for a logged-in buyer, with the note and «Зберегти» on", () => {
    const html = renderToString(
      <TailoringPanelBody
        tailoring={{ ...tailoring, requiredMeasurements: ["waist", "hips"] }}
        saved={{ waist: 68, hips: 94.5, chest: 88 }}
        isBuyer
        pending={false}
        onSubmit={() => {}}
      />,
    );
    expect(html).toContain(t.prefilled);
    expect(html).toMatch(/data-measurement="waist"[^>]*/);
    expect(html).toMatch(/value="68"/);
    expect(html).toMatch(/value="94.5"/);
    expect(html).not.toContain('value="88"');
    expect(html).toMatch(/<input type="checkbox" checked=""/);
    expect(html).toContain(t.saveToProfile);
  });

  it("a range refused by the server shows under its field (aria-describedby, aria-invalid)", () => {
    const html = renderToString(
      <MeasurementsForm
        keys={["waist", "hips"]}
        submitLabel={t.add}
        pendingLabel={t.adding}
        pending={false}
        error={
          new ApiError(400, "MEASUREMENTS_INVALID", {
            "measurements.waist": "MEASUREMENTS_INVALID",
          })
        }
        onSubmit={() => {}}
      />,
    );
    expect(html).toContain(t.outOfRange(50, 150));
    expect(html).toMatch(
      /aria-invalid="true" aria-describedby="[^"]*-waist-hint [^"]*-waist-error"/,
    );
    expect(html).toMatch(
      /aria-invalid="false" aria-describedby="[^"]*-hips-hint"/,
    );
  });

  it("«Як правильно виміряти»: the silhouette with a line per measurement and a tip each", () => {
    const html = renderToString(
      <MeasureGuideContent
        keys={["waist", "hips"]}
        titleId="g"
        onClose={() => {}}
      />,
    );
    expect(html).toContain("<svg");
    expect(html).toContain(`aria-label="${t.guideFigure}"`);
    for (const m of MEASUREMENTS) {
      expect(html).toContain(`data-measurement="${m.key}"`);
    }
    expect(html).toContain(t.tips.waist);
    expect(html).toContain(t.tips.hips);
    expect(html).not.toContain(t.tips.chest);
  });
});

const tailoredLine: CartLine = {
  variantId: "vT",
  productId: "p1",
  name: "Штани",
  brandName: "Lileya",
  photoUrl: null,
  productUrl: "https://brand.example/p",
  size: "Під мірки",
  color: "",
  priceUah: 2900,
  quantity: 1,
  lineTotalUah: 2900,
  available: true,
  tailored: true,
  measurements: { chest: 88, waist: 68, hips: 94 },
  measurementComment: "Трохи вільніше",
  leadTimeMinDays: 7,
  leadTimeMaxDays: 14,
  requiredMeasurements: ["chest", "waist", "hips"],
};

describe("a line «під мірки» in the cart", () => {
  const render = (line: CartLine) =>
    renderToString(
      <MemoryRouter>
        <CartLineMarkup
          line={line}
          error={undefined}
          confirming={false}
          onRemovePress={() => {}}
          onAskRemove={() => {}}
          onCancelRemove={() => {}}
          onChangeQuantity={() => {}}
        />
      </MemoryRouter>,
    );

  it("says «Під мірки» instead of a size, the short measurements, the price with the surcharge, «Змінити»", () => {
    const html = render(tailoredLine);
    expect(html).toContain(t.cartSize);
    expect(html).toContain("Груди 88 · Талія 68 · Стегна 94");
    expect(html).toContain(t.leadTime(7, 14));
    expect(html).toContain("2900 грн");
    expect(html).toContain(`aria-label="${t.changeLabel("Штани")}"`);
    expect(html).toContain(">" + t.change + "<");
  });

  it("an ordinary line stays as it was", () => {
    const html = render({
      ...tailoredLine,
      size: "M",
      tailored: false,
      measurements: undefined,
    });
    expect(html).not.toContain(t.change);
    expect(html).not.toContain("data-cart-measured");
  });

  it("explains why it can't be ordered", () => {
    expect(
      unavailableText({
        ...tailoredLine,
        available: false,
        unavailableReason: "TAILORING_OFF",
      }),
    ).toBe("Бренд більше не шиє цю річ під мірки");
    expect(
      unavailableText({
        ...tailoredLine,
        available: false,
        unavailableReason: "MEASUREMENTS_REQUIRED",
      }),
    ).toContain("Змінити");
  });
});

const tailoredCart: Cart = {
  groups: [
    {
      brandName: "Lileya",
      subtotalUah: 2900,
      items: [tailoredLine],
    },
  ],
  totalUah: 2900,
  itemCount: 1,
  readyForCheckout: true,
};

describe("checkout with a line «під мірки»", () => {
  function renderCheckout(cart: Cart): string {
    const client = new QueryClient();
    const config: AppConfig = { checkoutEnabled: true };
    client.setQueryData(appConfigQueryKey, config);
    client.setQueryData(cartQueryKey, cart);
    client.setQueryData(sessionQueryKey, { accountType: null, email: null });
    return renderToString(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={["/checkout"]}>
          <CheckoutPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
  }

  it("warns about returns and asks for a required «Я розумію»", () => {
    const html = renderCheckout(tailoredCart);
    expect(html).toContain(t.noReturnWarning);
    expect(html).toMatch(
      /<input[^>]*type="checkbox"[^>]*required=""[^>]*data-tailor-understood=""/,
    );
    expect(html).toContain(t.understand);
  });

  it("an order without it shows neither", () => {
    const plain: Cart = {
      ...tailoredCart,
      groups: [
        {
          ...tailoredCart.groups[0]!,
          items: [{ ...tailoredLine, tailored: false, size: "M" }],
        },
      ],
    };
    const html = renderCheckout(plain);
    expect(html).not.toContain(t.noReturnWarning);
    expect(html).not.toContain("data-tailor-understood");
    expect(hasTailored(plain)).toBe(false);
    // an unavailable line «під мірки» is not ordered: no warning either
    expect(
      hasTailored({
        groups: [
          {
            ...tailoredCart.groups[0]!,
            items: [{ ...tailoredLine, available: false }],
          },
        ],
      }),
    ).toBe(false);
  });

  it("adds the sewing days to the brand's parcel: the longest of its lines", () => {
    expect(
      parcelLeadTime([
        tailoredLine,
        { ...tailoredLine, leadTimeMinDays: 10, leadTimeMaxDays: 12 },
        {
          ...tailoredLine,
          tailored: false,
          leadTimeMinDays: 30,
          leadTimeMaxDays: 40,
        },
      ]),
    ).toEqual({ min: 10, max: 14 });
    expect(parcelLeadTime([{ ...tailoredLine, tailored: false }])).toBeNull();
    const html = renderToString(<OrderSummary cart={tailoredCart} />);
    expect(html).toContain(t.parcelLeadTime(7, 14));
    expect(html.replace(/<!-- -->/g, "")).toContain(`${t.cartSize} × 1`);
  });
});

describe("«Мої мірки» in the buyer's cabinet", () => {
  const section = (measurements: Record<string, number>, confirming = false) =>
    renderToString(
      <MeasurementsSection
        saved={{
          measurements,
          updatedAt: measurements.chest ? "2027-01-12T10:00:00Z" : undefined,
        }}
        editing={false}
        confirming={confirming}
        notice={null}
        onEdit={() => {}}
        onAskDelete={() => {}}
        onCancelDelete={() => {}}
        onDelete={() => {}}
        editor={null}
      />,
    );

  it("shows the saved ones with «Змінити» and «Видалити мірки»", () => {
    const html = section({ chest: 88, waist: 68.5 });
    expect(html).toContain(t.myTitle);
    expect(html).toContain(t.labels.chest);
    expect(html).toContain("68,5 см");
    expect(html).toContain(t.myEdit);
    expect(html).toContain(t.myDelete);
    expect(section({ chest: 88 }, true)).toContain(t.myDeleteConfirm);
  });

  it("says when nothing is saved, with «Додати мірки»", () => {
    const html = section({});
    expect(html).toContain(t.myEmpty);
    expect(html).toContain(t.myAdd);
    expect(html).not.toContain(t.myDelete);
  });
});

describe("the brand: settings and the order", () => {
  it("checks the settings like the server", () => {
    const draft = {
      enabled: true,
      surcharge: "500",
      minDays: "7",
      maxDays: "14",
      required: ["inseam" as const, "waist" as const],
    };
    expect(tailoringErrors(draft)).toEqual({});
    expect(toSettings(draft)).toEqual({
      enabled: true,
      surchargeUah: 500,
      leadTimeMinDays: 7,
      leadTimeMaxDays: 14,
      requiredMeasurements: ["waist", "inseam"],
    });
    expect(
      Object.keys(
        tailoringErrors({
          ...draft,
          surcharge: "-1",
          minDays: "10",
          maxDays: "5",
          required: [],
        }),
      ).sort(),
    ).toEqual(["days", "required", "surcharge"]);
    // off: no days or measurements needed
    expect(
      tailoringErrors({
        enabled: false,
        surcharge: "",
        minDays: "",
        maxDays: "",
        required: [],
      }),
    ).toEqual({});
  });

  it("the cabinet block: the toggle, the surcharge, the days, a checkbox per measurement, the hint", () => {
    const html = renderToString(
      <TailoringFormView
        draft={{
          enabled: true,
          surcharge: "500",
          minDays: "7",
          maxDays: "14",
          required: ["waist"],
        }}
        errors={{}}
        saving={false}
        saved={false}
        serverError={null}
        update={() => {}}
        onSubmit={() => {}}
      />,
    );
    expect(html).toContain(t.cabinetTitle);
    expect(html).toContain(t.cabinetEnabled);
    expect(html).toContain('role="switch"');
    expect(html).toContain(t.cabinetSurcharge);
    expect(html).toContain(t.cabinetLeadTime);
    expect(html).toContain(t.cabinetHint);
    for (const m of MEASUREMENTS) {
      expect(html).toContain(`data-measurement="${m.key}"`);
    }
  });

  it("the brand's order shows every measurement, the comment and the days", () => {
    const html = renderToString(
      <OrderItemMeasurements item={tailoredLine} full />,
    );
    expect(html).toContain(t.labels.chest);
    expect(html).toContain("88 см");
    expect(html).toContain("Трохи вільніше");
    expect(html).toContain(t.orderLeadTime(7, 14));
    expect(
      renderToString(
        <OrderItemMeasurements
          item={{ ...tailoredLine, tailored: false }}
          full
        />,
      ),
    ).toBe("");
  });
});
