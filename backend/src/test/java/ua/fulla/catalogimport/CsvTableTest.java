package ua.fulla.catalogimport;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;
import org.junit.jupiter.api.Test;

/** The CSV reader of the brand import (ADR-0017 addendum (3)): encodings, separators, quotes. */
class CsvTableTest {

    static byte[] fixture(String name) {
        try (InputStream in = CsvTableTest.class.getResourceAsStream("/csvimport/" + name)) {
            if (in == null) {
                throw new IllegalArgumentException("No fixture " + name);
            }
            return in.readAllBytes();
        } catch (IOException e) {
            throw new java.io.UncheckedIOException(e);
        }
    }

    private static CsvTable parse(String text) {
        return CsvTable.parse(text.getBytes(StandardCharsets.UTF_8)).orElseThrow();
    }

    @Test
    void utf8WithBomAndCommasQuotedFieldsKeepCommasAndLineBreaks() {
        CsvTable table = CsvTable.parse(fixture("products-utf8-comma.csv")).orElseThrow();

        assertThat(table.separator()).isEqualTo(',');
        assertThat(table.charset()).isEqualTo(StandardCharsets.UTF_8);
        assertThat(table.rows()).hasSize(4);
        // No BOM left in the first header cell.
        assertThat(table.rows().get(0).fields().get(0)).isEqualTo("Артикул*");
        List<String> dress = table.rows().get(1).fields();
        assertThat(dress.get(1)).isEqualTo("Сукня льняна міді");
        assertThat(dress.get(2)).isEqualTo("Льон 100%, шиття в Києві.\nДовжина 115 см.");
        assertThat(dress.get(6)).isEqualTo("S, M");
        assertThat(dress).hasSize(15);
        // The quoted line break doesn't add a row: the next record is row 3, as in Excel.
        assertThat(table.rows().get(2).number()).isEqualTo(3);
    }

    @Test
    void windows1251AndSemicolonsAreRecognised() {
        CsvTable table = CsvTable.parse(fixture("products-cp1251-semicolon.csv")).orElseThrow();

        assertThat(table.separator()).isEqualTo(';');
        assertThat(table.charset()).isEqualTo(CsvTable.WINDOWS_1251);
        assertThat(table.rows().get(0).fields().get(4)).isEqualTo("Ціна, грн");
        assertThat(table.rows().get(1).fields().get(1)).isEqualTo("  Светр в'язаний  ");
        assertThat(table.rows().get(3).fields().get(1)).isEqualTo("Пальто «Зима»");
    }

    @Test
    void separatorIsTheOneTheHeaderUsesMostOutsideQuotes() {
        assertThat(CsvTable.separator("a;b;\"c,d,e\"\n1,2,3")).isEqualTo(';');
        assertThat(CsvTable.separator("a,b,c")).isEqualTo(',');
        assertThat(CsvTable.separator("a\tb\tc")).isEqualTo('\t');
        assertThat(CsvTable.separator("one column")).isEqualTo(',');
    }

    @Test
    void quotesFollowRfc4180() {
        CsvTable table = parse("a,b,c\r\n\"say \"\"hi\"\"\",x\"y,\"\"\n\n\"last\"");

        assertThat(table.rows().get(1).fields()).containsExactly("say \"hi\"", "x\"y", "");
        assertThat(table.rows().get(2).isBlank()).isTrue();
        assertThat(table.rows().get(3).fields()).containsExactly("last");
        assertThat(table.rows().get(3).number()).isEqualTo(4);
    }

    @Test
    void lineEndingsOfEveryKindEndARecord() {
        CsvTable table = parse("h1;h2\r\n1;2\n3;4\r5;6");

        assertThat(table.rows()).extracting(CsvTable.Row::fields)
            .containsExactly(List.of("h1", "h2"), List.of("1", "2"), List.of("3", "4"), List.of("5", "6"));
    }

    @Test
    void binaryIsNotText() {
        byte[] png = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0x0D};

        assertThat(CsvTable.parse(png)).isEmpty();
    }

    @Test
    void utf16WithBomIsDecoded() {
        byte[] bom = {(byte) 0xFF, (byte) 0xFE};
        byte[] text = "Артикул\tНазва".getBytes(StandardCharsets.UTF_16LE);
        byte[] bytes = new byte[bom.length + text.length];
        System.arraycopy(bom, 0, bytes, 0, 2);
        System.arraycopy(text, 0, bytes, 2, text.length);

        CsvTable table = CsvTable.parse(bytes).orElseThrow();
        assertThat(table.separator()).isEqualTo('\t');
        assertThat(table.rows().get(0).fields()).containsExactly("Артикул", "Назва");
    }
}
