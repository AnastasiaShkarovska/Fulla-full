/**
 * Simple line icons of the buyer header, the feed and «Вподобане». Decorative: the link or button around an icon
 * carries the aria-label and title, so every SVG is aria-hidden.
 */
import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

function Icon({ children, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {children}
    </svg>
  );
}

const HEART_PATH =
  "M12 20.5s-7.5-4.6-7.5-10.1A4.4 4.4 0 0 1 12 7.6a4.4 4.4 0 0 1 7.5 2.8c0 5.5-7.5 10.1-7.5 10.1Z";

export function HeartIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d={HEART_PATH} />
    </Icon>
  );
}

/** «Вподобане» in the buyer header: a round heart in a thicker line. */
export function FavoritesIcon(props: IconProps) {
  return (
    <Icon strokeWidth={2} {...props}>
      <path d="M12 20s-8-4.7-8-10.4C4 6.9 6 5 8.4 5c1.6 0 2.9.8 3.6 2 .7-1.2 2-2 3.6-2C18 5 20 6.9 20 9.6 20 15.3 12 20 12 20Z" />
    </Icon>
  );
}

/** A magnifier: the product search (ADR-0025). */
export function SearchIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4.5 4.5" />
    </Icon>
  );
}

/** A globe: «Уся Україна» in the city picker. */
export function GlobeIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17" />
      <path d="M12 3.5c2.3 2.4 3.4 5.2 3.4 8.5s-1.1 6.1-3.4 8.5c-2.3-2.4-3.4-5.2-3.4-8.5S9.7 5.9 12 3.5z" />
    </Icon>
  );
}

/** A card with arrows to both sides: the swipe mechanic. */
export function SwipeIcon(props: IconProps) {
  return (
    <Icon strokeWidth={2} {...props}>
      {/* A hand dragging (swiping) a card: the finger with two arcs of motion above it. */}
      <path d="M8 13V4.5a1.5 1.5 0 0 1 3 0V12" />
      <path d="M11 11.5v-2a1.5 1.5 0 0 1 3 0V12" />
      <path d="M14 10.5a1.5 1.5 0 0 1 3 0V12" />
      <path d="M17 11.5a1.5 1.5 0 0 1 3 0V16a6 6 0 0 1-6 6h-1.79a6 6 0 0 1-5.01-2.7L7 19c-.31-.48-1.41-2.39-3.29-5.73a1.5 1.5 0 0 1 .54-2.02 1.87 1.87 0 0 1 2.28.28L8 13" />
      <path d="M2.54 5.59A13.5 13.5 0 0 1 5 4.17" />
      <path d="M14 3.46c1.32.35 2.56.9 3.69 1.61" />
    </Icon>
  );
}

/** A hanger with a sparkle: FULLA+ and its virtual try-on (ADR-0030). */
export function PlusTryOnIcon(props: IconProps) {
  return (
    <Icon strokeWidth={1.9} {...props}>
      <path d="M10 7.5a2 2 0 1 1 2.6 1.9c-.4.1-.6.5-.6.9v1.2" />
      <path d="M12 11.5 3.5 17.2c-.8.5-.4 1.8.5 1.8h16c.9 0 1.3-1.3.5-1.8L12 11.5Z" />
      <path d="M19 3v4M17 5h4" />
    </Icon>
  );
}

export function UserIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="8" r="3.5" />
      <path d="M5 20a7 7 0 0 1 14 0" />
    </Icon>
  );
}

/** A coat hanger: «Гардероб їжачка» on /account. */
export function HangerIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M9.5 6.5a2.5 2.5 0 1 1 3.6 2.24c-.66.33-1.1.98-1.1 1.72V11" />
      <path d="M12 11 3.6 17.1a1 1 0 0 0 .59 1.8h15.62a1 1 0 0 0 .59-1.8Z" />
    </Icon>
  );
}

/** A pencil: «Редагувати» on /account. */
export function PencilIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z" />
      <path d="m14.5 5.5 3 3" />
    </Icon>
  );
}

export function PinIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 21s-6-5.6-6-10.5a6 6 0 0 1 12 0C18 15.4 12 21 12 21Z" />
      <circle cx="12" cy="10.5" r="2" />
    </Icon>
  );
}

/** A thin chevron to the left (the hero carousel's «‹»): «Продовжити покупки» in the cart. */
export function ChevronLeftIcon(props: IconProps) {
  return (
    <Icon strokeWidth={1.25} {...props}>
      <path d="M15 5l-7 7 7 7" />
    </Icon>
  );
}

export function ChevronUpIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="m7 14 5-5 5 5" />
    </Icon>
  );
}

export function ChevronDownIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="m7 10 5 5 5-5" />
    </Icon>
  );
}

export function BurgerIcon(props: IconProps) {
  return (
    <Icon strokeWidth={2.4} {...props}>
      {/* Three wide lines with even, roomy gaps. */}
      <path d="M3 6h18M3 12h18M3 18h18" />
    </Icon>
  );
}

export function CloseIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M6 6l12 12M18 6 6 18" />
    </Icon>
  );
}

/** ↗ in a box — a link that opens another site (new tab). */
export function ExternalLinkIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M14 5h5v5" />
      <path d="M19 5l-8 8" />
      <path d="M17 13.5V18a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h4.5" />
    </Icon>
  );
}

/** ↻ — flip the product card. */
export function RotateIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" />
      <path d="M19.5 4.5v4h-4" />
    </Icon>
  );
}

export function CheckIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </Icon>
  );
}

export function QuestionIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.6 9.5a2.5 2.5 0 1 1 3.6 2.2c-.8.4-1.2.9-1.2 1.8v.5" />
      <path d="M12 17h.01" />
    </Icon>
  );
}

/** ↶ A curved arrow back: «Повернути попередню» in the swipe feed. */
export function UndoIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
    </Icon>
  );
}

/** ⓘ A small «i» in a circle: a hint (the site import card of the brand cabinet). */
export function InfoIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5.5" />
      <path d="M12 7.5h.01" />
    </Icon>
  );
}

/** Three sliders: the «Фільтри» button of the catalogue. */
export function FiltersIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 7h10M18 7h2M4 17h4M12 17h8M4 12h2M10 12h10" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="10" cy="17" r="2" />
      <circle cx="8" cy="12" r="2" />
    </Icon>
  );
}

/** An open eye: «Показати пароль». */
export function EyeIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="3" />
    </Icon>
  );
}

/** A crossed-out eye: the password is shown. */
export function EyeOffIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="3" />
      <path d="M4 4l16 16" />
    </Icon>
  );
}

/** A shopping bag: the cart (ADR-0029, only while checkout is on). */
export function BagIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M5.5 8.5h13l-1 11.5h-11Z" />
      <path d="M9 10.5V7a3 3 0 0 1 6 0v3.5" />
    </Icon>
  );
}

/** 🛒 A shopping cart (trolley): «Кошик» in the header, the side menu and the feed hint. */
export function CartIcon(props: IconProps) {
  return (
    <Icon strokeWidth={2} {...props}>
      {/* A shopping bag with a round handle, as in a boutique; a thicker line, like «Вподобане». */}
      <path d="M6.33 8h11.34a2 2 0 0 1 1.98 2.3l-1.26 8.16A3 3 0 0 1 15.43 21H8.57a3 3 0 0 1-2.96-2.54L4.35 10.3A2 2 0 0 1 6.33 8Z" />
      <path d="M9 11V6a3 3 0 0 1 6 0v5" />
    </Icon>
  );
}

/** A coat hanger: «Каталог» in the buyer header on a laptop (≥1024px). The hook on top and the
 *  triangle below; outline from Tabler Icons «hanger» (MIT). Not HangerIcon above: that one stays
 *  on /account and in the catalogue's «Образи». */
export function CatalogHangerIcon(props: IconProps) {
  return (
    <Icon strokeWidth={2} {...props}>
      <path d="M14 6a2 2 0 1 0 -4 0c0 1.667 .67 3 2 4h-.008l7.971 4.428a2 2 0 0 1 1.029 1.749v.823a1 1 0 0 1 -1 1h-16a1 1 0 0 1 -1 -1v-.823a2 2 0 0 1 1.029 -1.749l7.971 -4.428" />
    </Icon>
  );
}

/** ⊞ Four squares: «Каталог» in the side menu and in the header on a phone / tablet. */
export function GridIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="4" y="4" width="6.5" height="6.5" rx="1" />
      <rect x="13.5" y="4" width="6.5" height="6.5" rx="1" />
      <rect x="4" y="13.5" width="6.5" height="6.5" rx="1" />
      <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1" />
    </Icon>
  );
}

/** A list with ticks: «Мої замовлення». */
export function OrdersIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="5" y="3.5" width="14" height="17" rx="2" />
      <path d="M8.5 8.5h7M8.5 12h7M8.5 15.5h4" />
    </Icon>
  );
}

/** A box: «Відстежити посилку». */
export function ParcelIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z" />
      <path d="m4 7.5 8 4.5 8-4.5M12 12v9" />
    </Icon>
  );
}

/** A coin: «Бонусний рахунок». */
export function CoinIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="12" r="8" />
      <path d="M14.5 9.5c-.5-1-1.4-1.5-2.5-1.5-1.5 0-2.5.8-2.5 2s1 1.6 2.5 2 2.5.8 2.5 2-1 2-2.5 2c-1.1 0-2-.5-2.5-1.5M12 6.5V8M12 16v1.5" />
    </Icon>
  );
}

/** A sparkle: «Для тебе». */
export function SparkleIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 3.5c.6 4.2 2.3 5.9 6.5 6.5-4.2.6-5.9 2.3-6.5 6.5-.6-4.2-2.3-5.9-6.5-6.5 4.2-.6 5.9-2.3 6.5-6.5Z" />
      <path d="M18.5 15.5c.2 1.5.8 2.1 2.3 2.3-1.5.2-2.1.8-2.3 2.3-.2-1.5-.8-2.1-2.3-2.3 1.5-.2 2.1-.8 2.3-2.3Z" />
    </Icon>
  );
}

/** A megaphone: «Реклама на FULLA». */
export function MegaphoneIcon(props: IconProps) {
  return (
    <Icon strokeWidth={2} {...props}>
      <path d="M4 9.5v5h3.5L16 19V5L7.5 9.5H4Z" />
      <path d="M7.5 14.5 9 20h2.5l-1.2-3.9M19 9.5a4 4 0 0 1 0 5" />
    </Icon>
  );
}

/** A shop front: «Продавати на FULLA». */
export function StoreIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 9.5 5.5 4h13L20 9.5M4 9.5h16M4 9.5c0 1.4 1.1 2.5 2.5 2.5S9 10.9 9 9.5c0 1.4 1.1 2.5 2.5 2.5S14 10.9 14 9.5c0 1.4 1.1 2.5 2.5 2.5S20 10.9 20 9.5" />
      <path d="M5.5 12v8h13v-8M10 20v-4.5h4V20" />
    </Icon>
  );
}

/** An apple (App Store), filled. */
export function AppleIcon(props: IconProps) {
  return (
    <Icon {...props} fill="currentColor" stroke="none">
      <path d="M16.4 12.6c0-2.3 1.9-3.4 2-3.5-1.1-1.6-2.8-1.8-3.4-1.8-1.4-.1-2.8.9-3.5.9-.7 0-1.8-.8-3-.8-1.5 0-3 .9-3.8 2.3-1.6 2.8-.4 7 1.2 9.3.8 1.1 1.7 2.4 2.9 2.3 1.2 0 1.6-.7 3-.7s1.8.7 3 .7c1.3 0 2.1-1.1 2.8-2.3.9-1.3 1.3-2.6 1.3-2.6s-2.5-1-2.5-3.8ZM14.1 5.8c.6-.8 1.1-1.9 1-3-.9 0-2.1.6-2.7 1.4-.6.7-1.1 1.8-1 2.8 1 .1 2.1-.5 2.7-1.2Z" />
    </Icon>
  );
}

/** A play triangle (Google Play), filled. */
export function PlayStoreIcon(props: IconProps) {
  return (
    <Icon {...props} fill="currentColor" stroke="none">
      <path d="M4.5 3.3c-.3.3-.5.7-.5 1.3v14.8c0 .6.2 1 .5 1.3l8.3-8.7-8.3-8.7Zm9.4 9.8-2.4-2.5L5.6 21c.4.2.9.1 1.4-.2l6.9-7.7Zm0-2.2L7 3.2c-.5-.3-1-.4-1.4-.2l5.9 10.4 2.4-2.5Zm1.1 1.1 2.9 3.1 3-1.7c.9-.5.9-1.4 0-1.9l-3-1.7-2.9 2.2Z" />
    </Icon>
  );
}

/** › A small arrow to the right: a row that opens more. */
export function ChevronRightIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M9 5l7 7-7 7" />
    </Icon>
  );
}

/** A dress: «Жіноче». */
export function DressIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M9 3h6l-1 5 4.5 12.5h-13L10 8 9 3Z" />
    </Icon>
  );
}

/** A shirt: «Чоловіче». */
export function ShirtIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M8.5 4 4 6.5l2 4 2-1V20h8V9.5l2 1 2-4L15.5 4a3.5 3.5 0 0 1-7 0Z" />
    </Icon>
  );
}

/** A tag: «Бренди». */
export function TagIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3.5 12.5V4.5a1 1 0 0 1 1-1h8l8 8-9 9-8-8Z" />
      <circle cx="8" cy="8" r="1.5" />
    </Icon>
  );
}

/** A ruler: «Розмір» in the filter panel. */
export function RulerIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="2.5" y="7.5" width="19" height="9" rx="1.5" />
      <path d="M6.5 7.5v3M10 7.5v4.5M13.5 7.5v3M17 7.5v4.5" />
    </Icon>
  );
}

/** Two banknotes: «Ціна» in the filter panel. */
export function BanknotesIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="2.5" y="7.5" width="16" height="10" rx="1.5" />
      <circle cx="10.5" cy="12.5" r="2.25" />
      <path d="M5.5 4.5h14a2 2 0 0 1 2 2v8" />
    </Icon>
  );
}

/** A painter's palette: «Колір» in the filter panel. */
export function PaletteIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 3a9 9 0 0 0 0 18c1.1 0 1.75-.8 1.75-1.75 0-.5-.2-.9-.5-1.25-.3-.35-.5-.75-.5-1.25 0-.97.78-1.75 1.75-1.75H16a5 5 0 0 0 5-5c0-3.87-4.03-7-9-7Z" />
      <circle cx="7.5" cy="11.5" r="1" />
      <circle cx="10" cy="7.5" r="1" />
      <circle cx="14.5" cy="7.5" r="1" />
    </Icon>
  );
}

/** A sun over a snowflake line: «Сезон». */
export function SeasonIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8" />
    </Icon>
  );
}

/** A hand with a finger up: «Свайпати». */
export function HandIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M9 11V5a1.5 1.5 0 0 1 3 0v5.5M12 10V9a1.5 1.5 0 0 1 3 0v2M15 10.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-.5a6 6 0 0 1-5-2.7L4 14.5a1.5 1.5 0 0 1 2.4-1.8L9 15" />
    </Icon>
  );
}

/** A percent sign in a tag: «Акції» (cards on a brand's sale) in the menus. */
export function PercentIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M18.5 5.5l-13 13" />
      <circle cx="7" cy="7" r="2.5" />
      <circle cx="17" cy="17" r="2.5" />
    </Icon>
  );
}

/** «Тема сайту: Світла»: a sun. */
export function SunIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
    </Icon>
  );
}

/** «Тема сайту: Темна»: a crescent moon. */
export function MoonIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z" />
    </Icon>
  );
}

/** «Пошук голосом» in the header search: a microphone. */
export function MicIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7" />
    </Icon>
  );
}

/** A parcel with an arrow back: «Повернення і обмін» (ADR-0034). */
export function ReturnIcon(props: IconProps) {
  return (
    <Icon strokeWidth={2} {...props}>
      <path d="M3.5 4.5h17v4h-17Z" />
      <path d="M5 8.5V20h14V8.5" />
      <path d="M9 12.5h5a2.5 2.5 0 0 1 0 5h-2" />
      <path d="M11 10.5 9 12.5l2 2" />
    </Icon>
  );
}

/** A camera: «Додати фото» of a return request. */
export function CameraIcon(props: IconProps) {
  return (
    <Icon strokeWidth={2} {...props}>
      <path d="M4 8h3l1.5-2.5h7L17 8h3v11H4Z" />
      <circle cx="12" cy="13.5" r="3.5" />
    </Icon>
  );
}

/** A speech bubble: «Запитати бренд» and «Мої питання» (ADR-0035). */
export function MessageIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4.5 5.5h15a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H10l-4.5 3.5v-3.5h-1a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1Z" />
      <path d="M8 10h8M8 13h5" />
    </Icon>
  );
}

/** «Бренд тижня» (ADR-0037): a crown. */
export function CrownIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 17.5 3 7.5l5 4 4-6 4 6 5-4-1 10Z" />
      <path d="M4.5 20.5h15" />
    </Icon>
  );
}

/** A brand's level (ADR-0037, «Срібний» / «Золотий»): a medal on a ribbon. */
export function MedalIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M8 3h3l1.5 5M16 3h-3l-1.5 5" />
      <circle cx="12" cy="14.5" r="5.5" />
      <path d="m12 12 .9 1.8 2 .3-1.5 1.4.4 2-1.8-1-1.8 1 .4-2-1.5-1.4 2-.3Z" />
    </Icon>
  );
}

/** «Швидка відправка» (ADR-0037): a delivery van. */
export function TruckIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M2.5 6.5h11v9h-11ZM13.5 9.5h4l3 3.2v2.8h-7Z" />
      <circle cx="6.5" cy="17.5" r="1.8" />
      <circle cx="17" cy="17.5" r="1.8" />
    </Icon>
  );
}

/** A gift box with a bow: «Сертифікат FULLA» in the side menu. */
export function GiftIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="3.5" y="8" width="17" height="4" rx="0.5" />
      <path d="M5 12v8.5h14V12" />
      <path d="M12 8v12.5" />
      <path d="M12 8c-1.2-2.6-4.6-3.6-5.4-1.7C5.9 8 9.6 8 12 8Z" />
      <path d="M12 8c1.2-2.6 4.6-3.6 5.4-1.7C18.1 8 14.4 8 12 8Z" />
    </Icon>
  );
}

/** A QR code: «QR-кодом через застосунок банку» and «Сканувати» at checkout. */
export function QrIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="3.5" y="3.5" width="6" height="6" rx="0.5" />
      <rect x="14.5" y="3.5" width="6" height="6" rx="0.5" />
      <rect x="3.5" y="14.5" width="6" height="6" rx="0.5" />
      <path d="M14.5 14.5h2.5v2.5h-2.5zM18 18h2.5v2.5H18zM14.5 20.5h1M20.5 14.5v1" />
    </Icon>
  );
}

/** «Під мої мірки» (shared/tailoring): open scissors. */
export function ScissorsIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="6" cy="6.5" r="2.5" />
      <circle cx="6" cy="17.5" r="2.5" />
      <path d="M8.2 7.7 20 17M8.2 16.3 20 7M13.5 12h0" />
    </Icon>
  );
}
