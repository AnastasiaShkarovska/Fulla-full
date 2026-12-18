// Builds MOBILE_AUDIT.md from the findings of `npm run test:mobile`
// (test-results/mobile-audit/<screen>/<page>.json). Usage: node e2e/report.mjs
/* global URL, console */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";

const root = new URL("../test-results/mobile-audit/", import.meta.url).pathname;
const out = new URL("../MOBILE_AUDIT.md", import.meta.url).pathname;
const SCREENS = [
  "320x568",
  "360x780",
  "375x667",
  "390x844",
  "393x852",
  "412x915",
  "430x932",
  "844x390",
  "768x1024",
];

const rows = []; // one per element past the edge, per screen/page/state
const targets = new Map(); // component → { count, examples:Set, pages:Set }
const inputs = []; // inputs under 16px
const scroll = []; // horizontal scroll of the document itself
let pagesChecked = 0;

for (const screen of SCREENS) {
  let files;
  try {
    files = readdirSync(root + screen).filter((f) => f.endsWith(".json"));
  } catch {
    continue;
  }
  for (const file of files) {
    const d = JSON.parse(readFileSync(`${root}${screen}/${file}`, "utf8"));
    for (const [state, a] of Object.entries(d.states)) {
      pagesChecked++;
      const where = state === "page" ? d.page : `${d.page} + ${state}`;
      if (a.scrollWidth > a.innerWidth) {
        scroll.push({ screen, where, px: a.scrollWidth - a.innerWidth });
      }
      for (const o of a.offenders) {
        rows.push({ screen, where, path: d.path, ...o });
      }
      for (const t of a.smallTargets) {
        const k = t.component;
        const e = targets.get(k) ?? {
          count: 0,
          examples: new Map(),
          pages: new Set(),
        };
        e.count++;
        e.pages.add(d.page);
        const ex = `${t.selector} — ${t.width}×${t.height}${t.text ? ` «${t.text}»` : ""}`;
        if (!e.examples.has(t.selector)) e.examples.set(t.selector, ex);
        targets.set(k, e);
      }
      for (const i of a.smallInputs) inputs.push({ screen, where, ...i });
    }
  }
}

const esc = (s) => String(s).replace(/\|/g, "\\|");
const byComponent = new Map();
for (const r of rows) {
  const list = byComponent.get(r.component) ?? [];
  list.push(r);
  byComponent.set(r.component, list);
}
const components = [...byComponent.entries()].sort(
  (a, b) => b[1].length - a[1].length,
);

let md = `# Мобільний аудит FULLA

Автоматична перевірка \`frontend/e2e/mobile-overflow.spec.ts\` (Playwright, Chromium, \`npm run test:mobile\`).
Перевірено ${pagesChecked} станів (сторінка або сторінка з відкритим меню / каталогом / фільтрами / карткою)
на ${SCREENS.length} екранах: ${SCREENS.join(", ")}. Скріншоти: \`frontend/e2e/screenshots/<екран>/<сторінка>.png\` (не в git).

Як читати:
- **на скільки px** — наскільки елемент виходить за правий (або лівий) край екрана;
- **обрізано** — горизонтального скролу немає, бо \`.layout\` має \`overflow-x: clip\`, але вміст просто відрізаний по краю екрана (користувач його не бачить);
- **fixed** — елемент або його предок \`position: fixed\`.
У таблиці лише «найзовнішній» елемент, що вилазить: його нащадки не повторюються.

## Підсумок

- Горизонтальний скрол самої сторінки (\`scrollWidth > innerWidth\`): **${scroll.length}** випадків.
- Елементи за краєм екрана: **${rows.length}** (у ${components.length} компонентах).
- Поля вводу з шрифтом < 16px (iPhone зумить): **${inputs.length}**.
- Кнопки й посилання менші за 40×40 (попередження): **${[...targets.values()].reduce((s, e) => s + e.count, 0)}** у ${targets.size} компонентах.
`;

if (scroll.length) {
  md += `\n## Горизонтальний скрол сторінки\n\n| Сторінка | Екран | на скільки px |\n|---|---|---|\n`;
  for (const s of scroll) md += `| ${esc(s.where)} | ${s.screen} | ${s.px} |\n`;
}

md += `\n## Що стирчить — за компонентами\n`;
if (!components.length) md += `\nНічого не виходить за край екрана.\n`;
for (const [name, list] of components) {
  const screens = new Set(list.map((r) => r.screen));
  const pages = new Set(list.map((r) => r.where));
  const max = Math.max(...list.map((r) => r.over));
  md += `\n### ${name}\n\n${list.length} випадків, ${pages.size} сторінок/станів, ${screens.size} з ${SCREENS.length} екранів, найбільше +${max}px.\n\n`;
  md += `| Сторінка | Екран | Що стирчить (селектор) | на скільки px | Примітка |\n|---|---|---|---|---|\n`;
  const sorted = [...list].sort(
    (a, b) =>
      a.where.localeCompare(b.where) ||
      SCREENS.indexOf(a.screen) - SCREENS.indexOf(b.screen),
  );
  for (const r of sorted) {
    const note = [
      r.cutBy ? `обрізано (${r.cutBy.split(" > ").pop()})` : "",
      r.fixed ? "fixed" : "",
    ]
      .filter(Boolean)
      .join(", ");
    md += `| ${esc(r.where)} | ${r.screen} | \`${esc(r.selector)}\` | ${r.over} | ${esc(note)} |\n`;
  }
}

md += `
## Покриття і чого тест не перевірив

- **Сторінки** (з \`src/routes.tsx\`): головна, каталог, стрічка, пошук, розпродаж, вподобане, FULLA+, стиль, умови, 9 інфосторінок, вхід, реєстрація покупця й бренду, відновлення пароля, 404, успіх і невдача оплати; кошик, checkout (з товаром у кошику), кабінет покупця (головна, їжачок, профіль, замовлення); кабінет бренду (головна, профіль, товари, новий товар, замовлення, відгуки).
- **Картка товару** — це вікно поверх каталогу, головної й пошуку, окремого маршруту немає. Тест відкриває першу картку кнопкою «Відкрити картку: …».
- **Адмінки в роутері немає** (\`features/admin\` порожня), тому її не перевірено.
- **Без даних не перевірено:** \`/account/orders/:number\` (у тестового покупця немає замовлень), \`/brand/products/:id\` наявної картки (у тестового бренду немає товарів; перевірено лише \`/brand/products/new\`), \`/checkout/pay/fake\` і \`/checkout/return\` (потрібен платіж).
- **Панель «Каталог»** на телефонах вертикально не відкривалася: кнопки «Каталог» у шапці там немає (вона в бічному меню). Тому панель перевірено лише на 844×390. Бічне меню перевірено на всіх екранах.
- **Кабінет бренду** не має окремого мобільного меню («бургера»): на телефоні його пункти переносяться в кілька рядків (\`shared/Layout.module.css\`).
- **Тестові акаунти** реєструються через API при першому запуску, з випадковим паролем. Пароль лежить лише локально в \`e2e/.auth/accounts.json\` (не в git).
`;

md += `\n## Поля вводу з шрифтом менше 16px\n\n`;
if (!inputs.length) md += `Немає: усі поля мають font-size ≥ 16px.\n`;
else {
  md += `| Сторінка | Екран | Поле | Компонент | font-size |\n|---|---|---|---|---|\n`;
  for (const i of inputs) {
    md += `| ${esc(i.where)} | ${i.screen} | \`${esc(i.selector)}\`${i.text ? ` (${esc(i.text)})` : ""} | ${i.component} | ${i.fontSize}px |\n`;
  }
}

md += `\n## Малі кнопки й посилання (< 40×40, попередження)\n\nПо компонентах, з прикладами (розмір на екрані 390×844 може відрізнятися).\n\n| Компонент | Скільки разів | Сторінки | Приклади |\n|---|---|---|---|\n`;
for (const [name, e] of [...targets.entries()].sort(
  (a, b) => b[1].count - a[1].count,
)) {
  const examples = [...e.examples.values()]
    .slice(0, 3)
    .map((x) => esc(x))
    .join("<br>");
  md += `| ${name} | ${e.count} | ${[...e.pages].slice(0, 6).join(", ")}${e.pages.size > 6 ? ", …" : ""} | ${examples} |\n`;
}

// The hand-written part above the marker («що було → що зроблено») is kept; only the
// automatic part after it is replaced.
const MARKER =
  "<!-- AUTO-REPORT: everything below is written by e2e/report.mjs -->";
const previous = existsSync(out) ? readFileSync(out, "utf8") : "";
const head = previous.includes(MARKER)
  ? previous.slice(0, previous.indexOf(MARKER))
  : "";
// Under the hand-written part the automatic one is a section: its headings one level lower.
const auto = md
  .replace(/^(#{2,3}) /gm, "#$1 ")
  .replace(
    /^# Мобільний аудит FULLA/,
    "## Поточний стан (автоматична перевірка)",
  );
writeFileSync(out, head ? `${head}${MARKER}\n\n${auto}` : md);
console.log(
  `MOBILE_AUDIT.md: ${rows.length} elements past the edge, ${inputs.length} small inputs`,
);
