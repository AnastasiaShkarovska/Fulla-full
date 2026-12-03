package ua.fulla.products;

import java.net.URI;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.regex.Pattern;

/**
 * Guesses who an imported product is for. A pure function, no database, no network.
 *
 * <ol>
 *   <li>An explicit word in the source's category texts (most trusted first), then in the path of
 *       the product URL, then in the name: «жіноч…», «для жінок», «women», «dlya-zhinok» → WOMEN;
 *       «чолов…», «для чоловіків», «men», «man», «dlya-cholovikiv» → MEN; «унісекс», «unisex» →
 *       UNISEX. A text that names both women and men is unisex.</li>
 *   <li>Clothes worn only by women, in any of those texts: «сукня», «спідниця», «бюстгальтер»
 *       (and their forms, «dress», «skirt», «bra») → WOMEN.</li>
 *   <li>A card whose category is dresses or skirts (ADR-0019, also when it came from the
 *       source's data, not the name) → WOMEN.</li>
 *   <li>Otherwise UNISEX: such a card is shown in both sections.</li>
 * </ol>
 *
 * Shared examples with the frontend: shared/genders.examples.json.
 */
public final class GenderClassifier {

    private static final int FLAGS = Pattern.UNICODE_CHARACTER_CLASS | Pattern.CASE_INSENSITIVE;

    /** Latin words need their own edges: «women» must not count as «men», «dlya_zhinok» has «_». */
    private static final Pattern WOMEN = Pattern.compile(
        "жіноч|\\bжінк|\\bжінок|\\bженск|\\bженщин|zhinoch|zhinok|zhinky|zhensk"
            + "|(?<![a-z])wom[ae]n(?:s|'s)?(?![a-z])|(?<![a-z])ladies(?![a-z])|(?<![a-z])female(?![a-z])",
        FLAGS);

    private static final Pattern MEN = Pattern.compile(
        "\\bчолов|\\bмужск|\\bмужчин|cholovi|cholovy|muzhsk|muzhchin"
            + "|(?<![a-z])m[ae]n(?:s|'s)?(?![a-z])|(?<![a-z])male(?![a-z])",
        FLAGS);

    private static final Pattern UNISEX = Pattern.compile("унісекс|унисекс|unisex", FLAGS);

    /** Clothes only women wear: a card with one of these is women's even without a word for it. */
    private static final Pattern WOMEN_ONLY = Pattern.compile(
        "\\bсукн|\\bсукен|\\bсукон|\\bплатт|\\bплатье|\\bспідниц|\\bюбк|\\bбюстгальтер|\\bліфчик"
            + "|(?<![a-z])dress(?:es)?(?![a-z])|(?<![a-z])skirts?(?![a-z])|(?<![a-z])bras?(?![a-z])"
            + "|sukni|sukny|spidnyc",
        FLAGS);

    private GenderClassifier() {}

    /**
     * @param sourceTexts the source's own category texts, most trusted first; nulls and blanks are
     *                    skipped; may be empty
     * @param productUrl  the product page; only its path is read (a host like «man-brand.ua» says
     *                    nothing); may be null or not a URL
     * @param name        the product name; may be null
     */
    public static ProductGender classify(List<String> sourceTexts, String productUrl, String name) {
        return classify(sourceTexts, productUrl, name, null);
    }

    /** Like {@link #classify(List, String, String)}, with the card's category (may be null). */
    public static ProductGender classify(List<String> sourceTexts, String productUrl, String name,
            ProductCategory category) {
        List<String> texts = new ArrayList<>();
        if (sourceTexts != null) {
            texts.addAll(sourceTexts);
        }
        texts.add(urlPath(productUrl));
        texts.add(name);
        for (String text : texts) {
            Optional<ProductGender> said = said(text);
            if (said.isPresent()) {
                return said.get();
            }
        }
        for (String text : texts) {
            if (text != null && WOMEN_ONLY.matcher(normalize(text)).find()) {
                return ProductGender.WOMEN;
            }
        }
        if (category == ProductCategory.DRESSES || category == ProductCategory.SKIRTS) {
            return ProductGender.WOMEN;
        }
        return ProductGender.UNISEX;
    }

    /** The gender a hand-made card's name gives (the cabinet form's preselection). */
    public static ProductGender classifyName(String name) {
        return classify(List.of(), null, name);
    }

    /** What a text says in so many words: women, men, unisex, or nothing. */
    static Optional<ProductGender> said(String text) {
        if (text == null || text.isBlank()) {
            return Optional.empty();
        }
        String lower = normalize(text);
        if (UNISEX.matcher(lower).find()) {
            return Optional.of(ProductGender.UNISEX);
        }
        boolean women = WOMEN.matcher(lower).find();
        boolean men = MEN.matcher(lower).find();
        if (women && men) {
            return Optional.of(ProductGender.UNISEX);
        }
        if (women) {
            return Optional.of(ProductGender.WOMEN);
        }
        return men ? Optional.of(ProductGender.MEN) : Optional.empty();
    }

    private static String normalize(String text) {
        return text.toLowerCase(Locale.forLanguageTag("uk")).replace('ё', 'е');
    }

    /** The decoded path of a URL («/dlya-zhinok/sukni/x»), or null. */
    static String urlPath(String url) {
        if (url == null || url.isBlank()) {
            return null;
        }
        try {
            return URI.create(url.strip()).getPath();
        } catch (IllegalArgumentException e) {
            return null;
        }
    }
}
