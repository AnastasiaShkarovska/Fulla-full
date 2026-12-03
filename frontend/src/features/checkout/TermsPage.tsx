import styles from "../../shared/cart/shop.module.css";
import { useDocumentTitle } from "../../shared/documentTitle";
import { termsTexts as t } from "../../shared/messages.uk";

/**
 * /terms (ADR-0029): a TEMPLATE of the purchase terms. A draft that needs a lawyer before any
 * real sale: the seller, returns, the public offer and personal data must be written by one.
 * Always reachable (the checkbox on /checkout links here), even while checkout is off.
 */
export function TermsPage() {
  useDocumentTitle(`${t.title} — FULLA`);
  return (
    <article
      className={`${styles.page} ${styles.narrow}`}
      aria-labelledby="terms-title"
    >
      <h1 id="terms-title" className={styles.title}>
        {t.title}
      </h1>
      <p className={styles.draft} role="note">
        {t.draft}
      </p>
      <div className={styles.prose}>
        <h2>1. Хто продає</h2>
        <p>
          Продавцем кожного товару є бренд, зазначений у картці товару. FULLA —
          платформа, що приймає замовлення й оплату та передає їх брендам.
          [Реквізити оператора платформи (юридична особа / ФОП, код, адреса) —
          заповнити після реєстрації.]
        </p>
        <h2>2. Замовлення</h2>
        <p>
          Замовлення може містити товари кількох брендів; кожен бренд
          підтверджує й надсилає свою частину окремою посилкою. Товари «під
          замовлення» бренд підтверджує вручну; якщо товару немає, бренд
          скасовує свою частину, а оплачені кошти повертаються.
        </p>
        <h2>3. Оплата</h2>
        <p>
          Карткою онлайн через платіжний сервіс (дані картки FULLA не отримує й
          не зберігає) або накладеним платежем при отриманні. Під час
          онлайн-оплати товари резервуються на 15 хвилин. [Фіскальні чеки (ПРРО)
          — визначити з бухгалтером.]
        </p>
        <h2>4. Доставка</h2>
        <p>
          Новою Поштою у відділення, поштомат або курʼєром. Вартість доставки —
          за тарифами перевізника, сплачує отримувач.
        </p>
        <h2>5. Повернення й обмін</h2>
        <p>
          [Умови повернення відповідно до Закону України «Про захист прав
          споживачів» — 14 днів, порядок і хто сплачує доставку — узгодити з
          брендами й юристом.]
        </p>
        <h2>6. Персональні дані</h2>
        <p>
          Імʼя, телефон, email і адреса доставки потрібні, щоб виконати
          замовлення, і передаються лише бренду-продавцю та перевізнику.
          [Політика конфіденційності — окремий документ.]
        </p>
      </div>
    </article>
  );
}
