package ua.fulla.returns;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import ua.fulla.returns.ReturnValues.ReturnType;
import ua.fulla.returns.ReturnValues.Status;

/**
 * The letters of returns and exchanges (ADR-0034), the same DEMO "mail" as the orders'
 * (LoggingOrderMailer, ADR-0029): each goes to the backend log, marked [DEMO MAIL]; nothing leaves
 * the machine. To the brand: a new request. To the buyer: every change of the status. Never throws.
 */
@Component
class ReturnMailer {

    private static final Logger log = LoggerFactory.getLogger(ReturnMailer.class);

    /** Who gets the letters of one request. */
    record Contacts(String buyerEmail, String brandEmail, String orderNumber, String brandName, ReturnType type) {}

    void newRequest(Contacts to) {
        safely(() -> log.info("[DEMO MAIL] To: {}\nSubject: FULLA: нова заявка на {} до замовлення {}\n"
                + "  Розгляньте її протягом 3 днів у кабінеті: /brand/returns",
            to.brandEmail(), to.type() == ReturnType.EXCHANGE ? "обмін" : "повернення", to.orderNumber()));
    }

    void statusChanged(Contacts to, Status status, String note) {
        safely(() -> log.info("[DEMO MAIL] To: {}\nSubject: FULLA: заявка до замовлення {} ({}) — {}\n{}"
                + "  Деталі: /returns",
            to.buyerEmail(), to.orderNumber(), to.brandName(), label(status),
            note == null || note.isBlank() ? "" : "  " + note + "\n"));
    }

    static String label(Status status) {
        return switch (status) {
            case REQUESTED -> "заявку надіслано";
            case APPROVED -> "бренд погодив, надішліть річ";
            case REJECTED -> "бренд відмовив";
            case DISPUTE -> "заявку розглядає FULLA";
            case CANCELLED -> "заявку скасовано";
            case SHIPPED_BACK -> "річ у дорозі до бренду";
            case RECEIVED -> "бренд отримав річ";
            case REFUND_FAILED -> "повернення коштів затримується";
            case REFUNDED -> "гроші повернено";
            case EXCHANGE_SHIPPED -> "новий розмір надіслано";
            case CLOSED -> "заявку закрито";
        };
    }

    private static void safely(Runnable letter) {
        try {
            letter.run();
        } catch (RuntimeException e) {
            log.warn("A return letter was not written", e);
        }
    }
}
