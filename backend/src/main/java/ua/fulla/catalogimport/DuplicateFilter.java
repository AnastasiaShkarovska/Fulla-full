package ua.fulla.catalogimport;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * One product once per run of a source (ADR-0014): a page or a listing entry is a duplicate when
 * its {@code external_id}, its canonical URL or its SKU was already seen. Shops list one product
 * under several URLs (Andre Tan {@code palto-43058_2} and {@code palto-43058_3} both have SKU
 * 43058). The first one read wins.
 */
final class DuplicateFilter {

    private final Set<String> seen = new HashSet<>();

    /**
     * True the first time; false when any of the given keys was seen before. All non-blank keys
     * are remembered either way, so a later page that shares any one of them is a duplicate too.
     */
    boolean firstTime(String externalId, String canonicalUrl, List<String> skus) {
        List<String> keys = new ArrayList<>();
        add(keys, "id:", externalId);
        add(keys, "url:", canonicalUrl == null ? null : GenericSiteImporter.externalIdFor(canonicalUrl));
        for (String sku : skus) {
            add(keys, "sku:", sku == null ? null : sku.toLowerCase(Locale.ROOT));
        }
        boolean duplicate = keys.stream().anyMatch(seen::contains);
        seen.addAll(keys);
        return !duplicate;
    }

    boolean firstTime(String externalId, String canonicalUrl, String sku) {
        return firstTime(externalId, canonicalUrl, sku == null ? List.of() : List.of(sku));
    }

    private static void add(List<String> keys, String kind, String value) {
        String clean = ImportText.clean(value);
        if (clean != null) {
            keys.add(kind + clean);
        }
    }
}
