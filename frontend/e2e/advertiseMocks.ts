import type { Page, Route } from "@playwright/test";

/** «Заявки на рекламу» of the administrator with a long request, for the mobile audit. */
const REQUESTS = [
  {
    id: "ad-1",
    brandName: "Майстерня українського одягу «Лілея і доньки»",
    contactName: "Олександра Константинопольська-Величко",
    email:
      "a.very.long.address.of.the.contact.person@lileya-workshop.example.com",
    phone: "+380671234567",
    formats: [
      "HOME_BANNER",
      "FEED_BOOST",
      "WEEKLY_LOOK",
      "MENU_SELECTION",
      "INSTAGRAM",
    ],
    message:
      "Хочемо показати весняну колекцію.\nhttps://lileya-workshop.example.com/collections/spring-2027?very=long-address-without-spaces",
    createdAt: "2026-12-24T10:00:00Z",
  },
];

const json = (route: Route, body: unknown) =>
  route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify(body),
  });

export async function mockAdvertise(page: Page) {
  await page.route(/\/api\/session$/, (route) =>
    json(route, { accountType: "ADMIN", email: "admin@fulla.example" }),
  );
  await page.route(/\/api\/admin\/advertise-requests$/, (route) =>
    json(route, REQUESTS),
  );
}
