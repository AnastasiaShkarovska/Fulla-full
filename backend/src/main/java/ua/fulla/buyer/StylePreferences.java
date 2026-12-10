package ua.fulla.buyer;

import java.time.Instant;
import java.util.List;

/**
 * «Твій стиль» of a buyer (GET / PUT /api/me/style-preferences): what the swipe feed and «Усі
 * товари» put first for them. Every list may be empty; nothing here filters the catalogue.
 *
 * @param brands         brand keys of {@code GET /api/brands}
 * @param colors         colour keys of the «Колір» filter the buyer likes
 * @param dislikedColors colour keys shown less often («Не люблю»); never also in {@code colors}
 * @param styles         basic, classic, casual, sport, street, romantic, minimal, ethno, evening
 * @param topSizes       XS, S, M, L, XL
 * @param bottomSizes    XS…XL and 24…34
 * @param categories     category keys (ADR-0019) except «other»
 * @param fits           fitted, straight, oversized
 * @param occasions      everyday, office, date, party, travel
 * @param budgetMinUah   «від», whole UAH; null = no lower limit
 * @param budgetMaxUah   «до», whole UAH; null = no upper limit
 * @param personalFeed   «Персональна стрічка» on /feed
 * @param updatedAt      when it was last saved; null = never (the defaults)
 */
record StylePreferences(
        List<String> brands,
        List<String> colors,
        List<String> dislikedColors,
        List<String> styles,
        List<String> topSizes,
        List<String> bottomSizes,
        List<String> categories,
        List<String> fits,
        List<String> occasions,
        Integer budgetMinUah,
        Integer budgetMaxUah,
        boolean personalFeed,
        Instant updatedAt) {

    /** Nothing chosen yet: what GET answers for a buyer who never saved. */
    static StylePreferences empty() {
        return new StylePreferences(List.of(), List.of(), List.of(), List.of(), List.of(), List.of(), List.of(),
            List.of(), List.of(), null, null, true, null);
    }
}
