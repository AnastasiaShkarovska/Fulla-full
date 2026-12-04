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
 *   <li>Explicit words in every text — the source's category texts (its section: breadcrumbs,
 *       category path), the path of the product URL, the name and the description: «жіноч…»,
 *       «для жінок», «для неї», «women», «dlya-zhinok» → WOMEN; «чолов…», «для чоловіків»,
 *       «для нього», «men», «man», «dlya-cholovikiv» → MEN; «унісекс», «unisex» → UNISEX. They
 *       must agree: one text saying women and another men (the brand shows the item in both
 *       sections, or its texts contradict each other) makes it UNISEX, and so does «унісекс»
 *       anywhere. Better left out of a section than shown in the wrong one.</li>
 *   <li>No explicit word: clothes worn only by women in the category texts, the URL or the name
 *       (not the description, which may mention them in passing): «сукня», «спідниця»,
 *       «бюстгальтер», «купальник», «бікіні» (and «dress», «skirt», «bra», «bikini») → WOMEN.</li>
 *   <li>A card whose category is dresses or skirts (ADR-0019, also when it came from the
 *       source's data, not the name) → WOMEN.</li>
 *   <li>Otherwise UNISEX: such a card is in neither «Жіноче» nor «Чоловіче», only in the
 *       sections without a gender (every product, the brand pages, the feed without a section).</li>
 * </ol>
 * A source that sells only one gender has {@code default-gender} in the import config instead
 * (ImportProperties.Source): it decides for all its cards.
 *
 * Shared examples with the frontend: shared/genders.examples.json.
 */
public final class GenderClassifier {

    private static final int FLAGS = Pattern.UNICODE_CHARACTER_CLASS | Pattern.CASE_INSENSITIVE;

    /** Latin words need their own edges: «women» must not count as «men», «dlya_zhinok» has «_». */
    private static final Pattern WOMEN = Pattern.compile(
        "жіноч|\\bжінк|\\bжінок|\\bженск|\\bженщин|\\bдля\\s+неї\\b|zhinoch|zhinok|zhinky|zhensk"
            + "|(?<![a-z])wom[ae]n(?:s|'s)?(?![a-z])|(?<![a-z])ladies(?![a-z])|(?<![a-z])female(?![a-z])",
        FLAGS);

    private static final Pattern MEN = Pattern.compile(
        "\\bчолов|\\bмужск|\\bмужчин|\\bдля\\s+нього\\b|cholovi|cholovy|muzhsk|muzhchin"
            + "|(?<![a-z])m[ae]n(?:s|'s)?(?![a-z])|(?<![a-z])male(?![a-z])",
        FLAGS);

    private static final Pattern UNISEX = Pattern.compile("унісекс|унисекс|unisex", FLAGS);

    /** Clothes only women wear: a card with one of these is women's even without a word for it. */
    private static final Pattern WOMEN_ONLY = Pattern.compile(
        "\\bсукн|\\bсукен|\\bсукон|\\bплатт|\\bплатье|\\bспідниц|\\bюбк|\\bбюстгальтер|\\bліфчик"
            + "|\\bкупальник|\\bбікіні|\\bбикини"
            + "|(?<![a-z])dress(?:es)?(?![a-z])|(?<![a-z])skirts?(?![a-z])|(?<![a-z])bras?(?![a-z])"
            + "|(?<![a-z])bikini(?![a-z])|kupalnyk"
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
        return classify(sourceTexts, productUrl, name, null, category);
    }

    /**
     * Every rule: the source's category texts, the URL's path, the name and the description
     * (may be null) must agree on an explicit word, then the women-only clothes, then the category.
     */
    public static ProductGender classify(List<String> sourceTexts, String productUrl, String name,
            String description, ProductCategory category) {
        List<String> texts = new ArrayList<>();
        if (sourceTexts != null) {
            texts.addAll(sourceTexts);
        }
        texts.add(urlPath(productUrl));
        texts.add(name);
        Optional<ProductGender> said = agreed(texts, description);
        if (said.isPresent()) {
            return said.get();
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

    /**
     * A stored card again, by the rules above, without the source's category texts (they are not
     * stored): what its URL, name and description say must agree with the stored gender — which
     * came from those texts — else it is UNISEX; when they say nothing, a stored WOMEN or MEN
     * stays and only a UNISEX one is decided anew (clothes worn only by women, the category).
     */
    public static ProductGender reclassify(ProductGender stored, String productUrl, String name,
            String description, ProductCategory category) {
        Optional<ProductGender> said = agreed(java.util.Arrays.asList(urlPath(productUrl), name), description);
        if (said.isPresent()) {
            boolean contradicts = stored != ProductGender.UNISEX && said.get() != stored;
            return contradicts ? ProductGender.UNISEX : said.get();
        }
        return stored != ProductGender.UNISEX ? stored : classify(null, productUrl, name, null, category);
    }

    /** The gender a hand-made card's name gives (the cabinet form's preselection). */
    public static ProductGender classifyName(String name) {
        return classify(List.of(), null, name);
    }

    /**
     * What the texts (and the description) say in so many words, all together: nothing, one gender
     * they all agree on, or UNISEX when one says «унісекс» or they name both women and men.
     */
    private static Optional<ProductGender> agreed(List<String> texts, String description) {
        List<String> all = new ArrayList<>(texts);
        all.add(description);
        boolean women = false;
        boolean men = false;
        for (String text : all) {
            Optional<ProductGender> said = said(text);
            if (said.isEmpty()) {
                continue;
            }
            switch (said.get()) {
                case UNISEX -> {
                    return said;
                }
                case WOMEN -> women = true;
                case MEN -> men = true;
            }
        }
        if (women && men) {
            return Optional.of(ProductGender.UNISEX);
        }
        if (women) {
            return Optional.of(ProductGender.WOMEN);
        }
        return men ? Optional.of(ProductGender.MEN) : Optional.empty();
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
