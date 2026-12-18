package ua.fulla.questions;

import java.util.Locale;
import java.util.Optional;

/** The enums of questions: lower case in the DB ({@link #db}), UPPER_CASE in JSON (the name). */
final class QuestionValues {

    private QuestionValues() {}

    enum Topic {
        SIZE, MATERIAL, STOCK, DELIVERY, OTHER;

        String db() {
            return name().toLowerCase(Locale.ROOT);
        }

        static Topic fromDb(String value) {
            return valueOf(value.toUpperCase(Locale.ROOT));
        }

        static Optional<Topic> parse(String json) {
            return QuestionValues.parse(Topic.class, json);
        }
    }

    enum Status {
        OPEN, ANSWERED, CLOSED;

        String db() {
            return name().toLowerCase(Locale.ROOT);
        }

        static Status fromDb(String value) {
            return valueOf(value.toUpperCase(Locale.ROOT));
        }
    }

    /** Who wrote a message, or who reported one. */
    enum Author {
        BUYER, BRAND;

        String db() {
            return name().toLowerCase(Locale.ROOT);
        }

        static Author fromDb(String value) {
            return valueOf(value.toUpperCase(Locale.ROOT));
        }
    }

    /** The cabinet's tabs: «Нові» (OPEN), «Відповіли» (ANSWERED), «Закриті» (CLOSED). */
    enum BrandFilter {
        NEW, ANSWERED, CLOSED;

        Status status() {
            return switch (this) {
                case NEW -> Status.OPEN;
                case ANSWERED -> Status.ANSWERED;
                case CLOSED -> Status.CLOSED;
            };
        }
    }

    /** The administrator's decision on a report. */
    enum ReportAction {
        DISMISS, HIDE
    }

    enum ReportStatus {
        OPEN, RESOLVED;

        String db() {
            return name().toLowerCase(Locale.ROOT);
        }
    }

    static <E extends Enum<E>> Optional<E> parse(Class<E> type, String json) {
        if (json == null || json.isBlank()) {
            return Optional.empty();
        }
        try {
            return Optional.of(Enum.valueOf(type, json.strip().toUpperCase(Locale.ROOT)));
        } catch (IllegalArgumentException e) {
            return Optional.empty();
        }
    }
}
