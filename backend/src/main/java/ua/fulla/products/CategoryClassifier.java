package ua.fulla.products;

import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Guesses the category of a product (ADR-0019). A pure function, no database, no network.
 *
 * <ol>
 *   <li>The source's own data, in the order given: Shopify {@code product_type}, the feed's
 *       {@code g:product_type} / {@code g:google_product_category}, the JSON-LD {@code category}.
 *       For a path («Apparel &amp; Accessories &gt; Clothing &gt; Dresses») its last part is tried
 *       first, then the whole text.</li>
 *   <li>Keywords in the product name, Ukrainian (all cases: «сукня», «сукні», «сукень») and
 *       English.</li>
 *   <li>Otherwise {@link ProductCategory#OTHER}.</li>
 * </ol>
 *
 * <p>Inside one text the keyword that starts first wins (Ukrainian names start with the noun:
 * «Сукня-сорочка» is a dress, «Піджак з костюмної тканини» a jacket); at the same position the
 * longer one («t-shirt» before «shirt»). A set («костюм», «комплект») of pyjamas or underwear is
 * home clothing. The same name rules are mirrored on the frontend only to preselect the form
 * (shared/categories.ts); both sides are tested with shared/categories.examples.json.
 */
public final class CategoryClassifier {

    private record Rule(ProductCategory category, Pattern pattern) {}

    /** {@code \b} only works for Cyrillic with UNICODE_CHARACTER_CLASS. */
    private static Rule rule(ProductCategory category, String regex) {
        return new Rule(category, Pattern.compile(regex, Pattern.UNICODE_CHARACTER_CLASS | Pattern.CASE_INSENSITIVE));
    }

    private static final List<Rule> RULES = List.of(
        rule(ProductCategory.TOPS,
            "\\bфутболк|\\bфутболц|\\bтоп(?:и|ік|іки|ом|у|а)?\\b|\\bмайк|\\bмайц|\\bлонгслів|\\bполо\\b|\\bpolos?\\b|\\bбоді\\b|\\bкорсет(?:и|а|у|ом|ів)?\\b|\\bтунік"
                + "|\\bt-?shirts?\\b|\\btees?\\b|\\btops?\\b|\\btank\\b|\\blongsleeve|\\bcorsets?\\b|\\bbody(?:suits?)?\\b"),
        rule(ProductCategory.SHIRTS,
            "\\bсорочк|\\bсорочц|\\bблуз|\\bрубашк|\\bshirts?\\b|\\bblouses?\\b"),
        rule(ProductCategory.KNITWEAR,
            "\\bсветр|\\bсвитер|\\bхуді\\b|\\bсвітшот|\\bкардиган|\\bджемпер|\\bкофт|\\bпуловер|\\bводолазк"
                + "|\\bтолстовк|\\bhood(?:ie|y)|\\bsweatshirts?\\b|\\bsweaters?\\b|\\bcardigans?\\b|\\bjumpers?\\b"
                + "|\\bpullovers?\\b|\\bknitwear\\b"),
        rule(ProductCategory.DRESSES,
            "\\bсукн|\\bсукен|\\bсукон|\\bплатт|\\bплатье|\\bdress(?:es)?\\b"),
        rule(ProductCategory.SKIRTS,
            "\\bспідниц|\\bюбк|\\bskirts?\\b"),
        rule(ProductCategory.TROUSERS,
            // «джинсова куртка» is a jacket, not jeans
            "\\bштан|\\bджинс(?!ов)|\\bбрюк|\\bлегінс|\\bлосин|\\bкюлот|\\bджогер"
                + "|\\btrousers\\b|\\bjeans\\b|\\bpants\\b|\\bleggings\\b|\\bjoggers?\\b"),
        rule(ProductCategory.SHORTS,
            "\\bшорт|\\bбермуд|\\bshorts\\b"),
        rule(ProductCategory.JACKETS,
            "\\bпіджак|\\bпиджак|\\bжакет|\\bблейзер|\\bжилет|\\bblazers?\\b"),
        rule(ProductCategory.OUTERWEAR,
            "\\bпальт|\\bкуртк|\\bкуртц|\\bпуховик|\\bкожух|\\bтренч|\\bкейп|\\bпарк(?:а|и|у|ою)\\b|\\bплащ"
                + "|\\bбомбер|\\bвітровк|\\bанорак|\\bдублянк|\\bшуб(?:а|и|у|ою)?\\b|\\bверхн"
                + "|\\bcoats?\\b|\\bjackets?\\b|\\bparkas?\\b|\\bpuffer|\\btrench|\\bouterwear\\b|\\bbombers?\\b"),
        rule(ProductCategory.SUITS,
            // «костюмна тканина» is not a suit
            "\\bкостюм(?!н)|\\bкомплект|\\bsuits?\\b"),
        rule(ProductCategory.JUMPSUITS,
            "\\bкомбінезон|\\bкомбинезон|\\bкомбез|\\bjumpsuits?\\b|\\boveralls?\\b|\\brompers?\\b"),
        rule(ProductCategory.HOME,
            "\\bпіжам|\\bпижам|\\bбілизн|\\bхалат|\\bнічн(?:а|ий|ої|у)\\b|\\bдомашн|\\bбюстгальтер"
                + "|\\bтрус(?:и|ики)\\b|\\bpyjamas?\\b|\\bpajamas?\\b|\\brobes?\\b"
                + "|\\blingerie\\b|\\bunderwear\\b|\\bsleepwear\\b|\\bloungewear\\b|\\bbras?\\b"));

    private static final Rule HOME = RULES.get(RULES.size() - 1);

    private CategoryClassifier() {}

    /**
     * @param sourceTexts the source's own category texts, most trusted first; nulls and blanks are
     *                    skipped; may be empty (a hand-made card, the backfill)
     * @param name        the product name; may be null
     */
    public static ProductCategory classify(List<String> sourceTexts, String name) {
        for (String text : sourceTexts) {
            Optional<ProductCategory> fromSource = fromSourceText(text);
            if (fromSource.isPresent()) {
                return fromSource.get();
            }
        }
        return fromText(name).orElse(ProductCategory.OTHER);
    }

    /** The category a name alone gives. */
    public static ProductCategory classifyName(String name) {
        return classify(List.of(), name);
    }

    /** A category path: its last part first («… > Clothing > Dresses»), then the whole text. */
    static Optional<ProductCategory> fromSourceText(String text) {
        if (text == null || text.isBlank()) {
            return Optional.empty();
        }
        int gt = Math.max(text.lastIndexOf('>'), text.lastIndexOf('/'));
        if (gt >= 0) {
            Optional<ProductCategory> last = fromText(text.substring(gt + 1));
            if (last.isPresent()) {
                return last;
            }
        }
        return fromText(text);
    }

    /** The keyword that starts first wins; at the same position the longer one. */
    static Optional<ProductCategory> fromText(String text) {
        if (text == null || text.isBlank()) {
            return Optional.empty();
        }
        String lower = text.toLowerCase(Locale.forLanguageTag("uk")).replace('ё', 'е');
        ProductCategory best = null;
        int bestStart = Integer.MAX_VALUE;
        int bestLength = 0;
        for (Rule rule : RULES) {
            Matcher m = rule.pattern().matcher(lower);
            if (m.find()) {
                int length = m.end() - m.start();
                if (m.start() < bestStart || (m.start() == bestStart && length > bestLength)) {
                    best = rule.category();
                    bestStart = m.start();
                    bestLength = length;
                }
            }
        }
        // «Піжамний комплект», «Комплект білизни»: a set of home clothing is home clothing.
        if (best == ProductCategory.SUITS && HOME.pattern().matcher(lower).find()) {
            return Optional.of(ProductCategory.HOME);
        }
        return Optional.ofNullable(best);
    }
}
