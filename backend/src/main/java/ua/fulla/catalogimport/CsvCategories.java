package ua.fulla.catalogimport;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import ua.fulla.products.ProductCategory;

/**
 * «Категорія» of the brand's CSV file (ADR-0017, addendum (3)): one of the fixed categories of
 * ADR-0019 by the name the cabinet shows (data-model.md §2.3, frontend messages.uk.ts
 * {@code categoryLabels}; CsvCategoriesTest keeps the two lists equal) or by its key. Case,
 * spaces, punctuation and the part in brackets do not matter: «верхній одяг» = «Верхній одяг
 * (пальта, куртки)».
 */
final class CsvCategories {

    /** The names of the cabinet and the template's instruction, in display order. */
    static final Map<ProductCategory, String> NAMES;

    static {
        Map<ProductCategory, String> names = new LinkedHashMap<>();
        names.put(ProductCategory.TOPS, "Футболки й топи");
        names.put(ProductCategory.SHIRTS, "Сорочки й блузи");
        names.put(ProductCategory.KNITWEAR, "Светри, худі й світшоти");
        names.put(ProductCategory.DRESSES, "Сукні");
        names.put(ProductCategory.SKIRTS, "Спідниці");
        names.put(ProductCategory.TROUSERS, "Штани й джинси");
        names.put(ProductCategory.SHORTS, "Шорти");
        names.put(ProductCategory.JACKETS, "Піджаки й жакети");
        names.put(ProductCategory.OUTERWEAR, "Верхній одяг (пальта, куртки)");
        names.put(ProductCategory.SUITS, "Костюми й комплекти");
        names.put(ProductCategory.JUMPSUITS, "Комбінезони");
        names.put(ProductCategory.HOME, "Білизна й домашній одяг");
        names.put(ProductCategory.OTHER, "Інше");
        NAMES = java.util.Collections.unmodifiableMap(names);
    }

    private static final Map<String, ProductCategory> BY_KEY = new LinkedHashMap<>();

    static {
        NAMES.forEach((category, name) -> {
            BY_KEY.put(CsvProducts.headerKey(name), category);
            BY_KEY.put(CsvProducts.headerKey(category.key()), category);
            // «Сорочки і блузи», «Сорочки та блузи»: the same as «й».
            BY_KEY.put(CsvProducts.headerKey(name.replace(" й ", " і ")), category);
            BY_KEY.put(CsvProducts.headerKey(name.replace(" й ", " та ")), category);
        });
    }

    private CsvCategories() {}

    static Optional<ProductCategory> find(String text) {
        if (text == null) {
            return Optional.empty();
        }
        return Optional.ofNullable(BY_KEY.get(CsvProducts.headerKey(text)));
    }
}
