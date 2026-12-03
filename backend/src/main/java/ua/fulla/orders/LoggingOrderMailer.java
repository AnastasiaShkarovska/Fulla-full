package ua.fulla.orders;

import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/**
 * DEMO "mail" of orders (ADR-0029): every letter goes to the backend log, marked [DEMO MAIL];
 * nothing leaves the machine. Not for real buyers: the log then holds their contacts.
 */
@Component
class LoggingOrderMailer implements OrderMailer {

    private static final Logger log = LoggerFactory.getLogger(LoggingOrderMailer.class);

    @Override
    public void orderConfirmed(OrderViews.OrderDetails order) {
        String lines = order.brandOrders().stream()
            .flatMap(bo -> bo.items().stream().map(i -> "  " + bo.brandName() + " · " + i.name() + " · "
                + i.size() + " × " + i.quantity() + " — " + i.priceUah() * i.quantity() + " грн"))
            .collect(Collectors.joining("\n"));
        log.info("[DEMO MAIL] To: {}\nSubject: FULLA: замовлення {} прийнято\n{}\n  Разом: {} грн. Доставка: {}, {}"
                + " — за тарифами перевізника.",
            order.contact().email(), order.number(), lines, order.totalUah(), order.delivery().cityName(),
            order.delivery().warehouseName() != null ? order.delivery().warehouseName() : order.delivery().address());
    }

    @Override
    public void newBrandOrder(String brandEmail, String orderNumber, OrderViews.BrandOrderView brandOrder) {
        log.info("[DEMO MAIL] To: {}\nSubject: FULLA: нове замовлення {} ({} грн, позицій: {})\n"
                + "  Підтвердіть його в кабінеті: /brand/orders",
            brandEmail, orderNumber, brandOrder.subtotalUah(), brandOrder.items().size());
    }

    @Override
    public void shipped(String buyerEmail, String orderNumber, String brandName, String ttn, String trackingUrl) {
        log.info("[DEMO MAIL] To: {}\nSubject: FULLA: {} відправив замовлення {}\n  ТТН: {}. Відстежити: {}",
            buyerEmail, brandName, orderNumber, ttn, trackingUrl);
    }

    @Override
    public void cancelled(String buyerEmail, String orderNumber, String brandName, String reason) {
        log.info("[DEMO MAIL] To: {}\nSubject: FULLA: {} скасував частину замовлення {}\n  Причина: {}",
            buyerEmail, brandName, orderNumber, reason);
    }
}
