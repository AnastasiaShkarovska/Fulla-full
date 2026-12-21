package ua.fulla.common;

import java.math.BigDecimal;
import java.util.Arrays;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * «Пошиття під мірки»: the one list of the measurements a brand may ask and a buyer gives, in
 * centimetres, with the range each one may take (the frontend repeats it in
 * shared/tailoring/measurements.ts). The order of the list is the order of the fields.
 */
public final class Measurements {

    /** A measurement: its key (JSON, DB), the smallest and the largest value in cm. */
    public enum Measurement {
        HEIGHT("height", 120, 220),
        CHEST("chest", 60, 160),
        WAIST("waist", 50, 150),
        HIPS("hips", 60, 170),
        SLEEVE("sleeve", 40, 80),
        INSEAM("inseam", 50, 100),
        SHOULDERS("shoulders", 30, 60);

        private final String key;
        private final int min;
        private final int max;

        Measurement(String key, int min, int max) {
            this.key = key;
            this.min = min;
            this.max = max;
        }

        public String key() {
            return key;
        }

        public int min() {
            return min;
        }

        public int max() {
            return max;
        }

        public static Optional<Measurement> of(String key) {
            return Arrays.stream(values()).filter(m -> m.key.equals(key)).findFirst();
        }
    }

    /** The buyer's comment for the brand. */
    public static final int MAX_COMMENT = 500;

    private Measurements() {}

    /** Is it a key of the list. */
    public static boolean isKey(String key) {
        return Measurement.of(key).isPresent();
    }

    /** The keys in the list's order (a brand's choice is stored and shown in it). */
    public static List<String> ordered(Collection<String> keys) {
        return Arrays.stream(Measurement.values()).map(Measurement::key).filter(keys::contains).toList();
    }

    /**
     * The checked measurements, in the list's order, as whole or half centimetres: every
     * {@code required} key given and in its range; any other given key must be known and in range
     * too. A field error per wrong key ({@code measurements.<key>}) and for the comment; one
     * {@code 400 MEASUREMENTS_INVALID} with all of them.
     */
    public static Map<String, BigDecimal> validate(Map<String, ? extends Number> given, Collection<String> required,
            String comment) {
        Map<String, ErrorCode> errors = new LinkedHashMap<>();
        Map<String, BigDecimal> values = new LinkedHashMap<>();
        Map<String, ? extends Number> input = given == null ? Map.of() : given;
        for (String key : input.keySet()) {
            if (!isKey(key)) {
                errors.put("measurements." + key, ErrorCode.MEASUREMENTS_INVALID);
            }
        }
        for (Measurement m : Measurement.values()) {
            Number raw = input.get(m.key());
            if (raw == null) {
                if (required.contains(m.key())) {
                    errors.put("measurements." + m.key(), ErrorCode.MEASUREMENTS_INVALID);
                }
                continue;
            }
            BigDecimal value = new BigDecimal(raw.toString());
            // Half a centimetre is the finest a tape measure gives.
            boolean half = value.multiply(BigDecimal.TWO).stripTrailingZeros().scale() <= 0;
            if (!half || value.compareTo(BigDecimal.valueOf(m.min())) < 0
                    || value.compareTo(BigDecimal.valueOf(m.max())) > 0) {
                errors.put("measurements." + m.key(), ErrorCode.MEASUREMENTS_INVALID);
                continue;
            }
            values.put(m.key(), value.stripTrailingZeros().scale() < 0 ? value.setScale(0) : value.stripTrailingZeros());
        }
        if (comment != null && comment.strip().length() > MAX_COMMENT) {
            errors.put("measurementComment", ErrorCode.MEASUREMENTS_INVALID);
        }
        if (!errors.isEmpty()) {
            throw new ApiException(org.springframework.http.HttpStatus.BAD_REQUEST, ErrorCode.MEASUREMENTS_INVALID,
                "Measurements are missing or out of range", errors);
        }
        return values;
    }

    private static final tools.jackson.databind.json.JsonMapper JSON =
        tools.jackson.databind.json.JsonMapper.builder().build();

    /** For a jsonb column: {"chest": 88, "waist": 68.5}; null for none. */
    public static String toJson(Map<String, BigDecimal> values) {
        return values == null ? null : JSON.writeValueAsString(values);
    }

    /** Back from a jsonb column, in the list's order; null for SQL NULL. */
    public static Map<String, BigDecimal> fromJson(String json) {
        if (json == null) {
            return null;
        }
        tools.jackson.databind.JsonNode node = JSON.readTree(json);
        Map<String, BigDecimal> ordered = new LinkedHashMap<>();
        for (Measurement m : Measurement.values()) {
            tools.jackson.databind.JsonNode value = node.get(m.key());
            if (value != null && value.isNumber()) {
                ordered.put(m.key(), value.decimalValue());
            }
        }
        return ordered;
    }

    /** The comment as stored: trimmed, null when blank. */
    public static String comment(String comment) {
        return comment == null || comment.isBlank() ? null : comment.strip();
    }
}
