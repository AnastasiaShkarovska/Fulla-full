package ua.fulla.catalogimport;

import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.Charset;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

/**
 * A brand's CSV file as rows of text (ADR-0017, addendum 2026-12-02 (3)). No library: the JDK
 * decodes, this class splits.
 * <ul>
 *   <li><b>Encoding:</b> a UTF-8 or UTF-16 byte order mark decides; otherwise the bytes are
 *       UTF-8 if they decode as strict UTF-8, else windows-1251 (what Excel saves on a Ukrainian
 *       Windows). A file with NUL characters is not text.</li>
 *   <li><b>Separator:</b> {@code ;}, {@code ,} or a tab, whichever the header row has most of
 *       outside quotes ({@code ,} on a tie).</li>
 *   <li><b>Quotes</b> as in RFC 4180: a quoted field may hold the separator, line breaks and
 *       {@code ""} for one quote. A quote inside an unquoted field is kept as text.</li>
 * </ul>
 * Each record keeps its number (the header is row 1): the row number a spreadsheet shows, also
 * when a quoted field spans several lines (Excel keeps such a cell in one row).
 */
record CsvTable(char separator, Charset charset, List<Row> rows) {

    static final Charset WINDOWS_1251 = Charset.forName("windows-1251");

    /** One record: its number in the file (1 = the header) and its fields, as read. */
    record Row(int number, List<String> fields) {

        boolean isBlank() {
            return fields.stream().allMatch(field -> field.isBlank());
        }
    }

    CsvTable {
        rows = List.copyOf(rows);
    }

    /** Empty when the bytes are not text (NUL characters). */
    static Optional<CsvTable> parse(byte[] bytes) {
        Decoded decoded = decode(bytes);
        if (decoded.text().indexOf('\0') >= 0) {
            return Optional.empty();
        }
        char separator = separator(decoded.text());
        return Optional.of(new CsvTable(separator, decoded.charset(), split(decoded.text(), separator)));
    }

    private record Decoded(String text, Charset charset) {}

    private static Decoded decode(byte[] bytes) {
        if (startsWith(bytes, 0xEF, 0xBB, 0xBF)) {
            return new Decoded(new String(bytes, 3, bytes.length - 3, StandardCharsets.UTF_8), StandardCharsets.UTF_8);
        }
        if (startsWith(bytes, 0xFF, 0xFE)) {
            return new Decoded(new String(bytes, 2, bytes.length - 2, StandardCharsets.UTF_16LE),
                StandardCharsets.UTF_16LE);
        }
        if (startsWith(bytes, 0xFE, 0xFF)) {
            return new Decoded(new String(bytes, 2, bytes.length - 2, StandardCharsets.UTF_16BE),
                StandardCharsets.UTF_16BE);
        }
        try {
            String text = StandardCharsets.UTF_8.newDecoder()
                .onMalformedInput(CodingErrorAction.REPORT)
                .onUnmappableCharacter(CodingErrorAction.REPORT)
                .decode(ByteBuffer.wrap(bytes))
                .toString();
            return new Decoded(text, StandardCharsets.UTF_8);
        } catch (CharacterCodingException notUtf8) {
            return new Decoded(new String(bytes, WINDOWS_1251), WINDOWS_1251);
        }
    }

    private static boolean startsWith(byte[] bytes, int... prefix) {
        if (bytes.length < prefix.length) {
            return false;
        }
        for (int i = 0; i < prefix.length; i++) {
            if ((bytes[i] & 0xFF) != prefix[i]) {
                return false;
            }
        }
        return true;
    }

    /** The separator the first record (the header) uses most, outside quotes. */
    static char separator(String text) {
        int semicolons = 0;
        int commas = 0;
        int tabs = 0;
        boolean quoted = false;
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (c == '"') {
                quoted = !quoted;
            } else if (!quoted && (c == '\n' || c == '\r')) {
                break;
            } else if (!quoted && c == ';') {
                semicolons++;
            } else if (!quoted && c == ',') {
                commas++;
            } else if (!quoted && c == '\t') {
                tabs++;
            }
        }
        if (semicolons > commas && semicolons >= tabs) {
            return ';';
        }
        return tabs > commas ? '\t' : ',';
    }

    private static List<Row> split(String text, char separator) {
        List<Row> rows = new ArrayList<>();
        List<String> fields = new ArrayList<>();
        StringBuilder field = new StringBuilder();
        boolean quoted = false;
        boolean fieldStarted = false;
        int i = 0;
        while (i < text.length()) {
            char c = text.charAt(i);
            if (quoted) {
                if (c == '"') {
                    if (i + 1 < text.length() && text.charAt(i + 1) == '"') {
                        field.append('"');
                        i += 2;
                        continue;
                    }
                    quoted = false;
                } else {
                    field.append(c);
                }
                i++;
                continue;
            }
            if (c == '"' && !fieldStarted) {
                quoted = true;
                fieldStarted = true;
            } else if (c == separator) {
                fields.add(field.toString());
                field.setLength(0);
                fieldStarted = false;
            } else if (c == '\r' || c == '\n') {
                if (c == '\r' && i + 1 < text.length() && text.charAt(i + 1) == '\n') {
                    i++;
                }
                fields.add(field.toString());
                rows.add(new Row(rows.size() + 1, List.copyOf(fields)));
                fields.clear();
                field.setLength(0);
                fieldStarted = false;
            } else {
                field.append(c);
                fieldStarted = true;
            }
            i++;
        }
        if (fieldStarted || field.length() > 0 || !fields.isEmpty()) {
            fields.add(field.toString());
            rows.add(new Row(rows.size() + 1, List.copyOf(fields)));
        }
        return rows;
    }
}
