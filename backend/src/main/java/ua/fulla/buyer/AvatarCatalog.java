package ua.fulla.buyer;

import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * The items of «Гардероб їжачка» (ADR-0023): static code, not a table. The frontend has the same
 * catalogue with the pictures (frontend/src/shared/avatar/wardrobe.ts); both are checked against
 * frontend/src/shared/avatar/avatarItems.examples.json (R-T17). A new item = one line here and one
 * entry with its picture there.
 */
final class AvatarCatalog {

    /** Item ID → slot. One item per slot; different slots combine unless listed below. */
    static final Map<String, String> SLOTS = slots();

    /** Slots that never combine: the hood of a hoodie leaves no room for a hat. */
    static final List<Set<String>> INCOMPATIBLE_SLOTS = List.of(Set.of("head", "costume"));

    /** More IDs than this is never a valid set (there are only so many slots). */
    static final int MAX_ITEMS = 10;

    private AvatarCatalog() {}

    private static Map<String, String> slots() {
        Map<String, String> slots = new LinkedHashMap<>();
        slots.put("beanie-hat", "head");
        slots.put("scarf", "neck");
        slots.put("hoodie-bear", "costume");
        slots.put("hoodie-frog", "costume");
        return Map.copyOf(slots);
    }

    /** Why the set cannot be worn (developer-facing English), or null when it can. */
    static String problem(List<String> itemIds) {
        Set<String> usedSlots = new HashSet<>();
        for (String id : itemIds) {
            String slot = id == null ? null : SLOTS.get(id);
            if (slot == null) {
                return "unknown avatar item: " + id;
            }
            if (!usedSlots.add(slot)) {
                return "two items in the slot " + slot;
            }
        }
        for (Set<String> pair : INCOMPATIBLE_SLOTS) {
            if (usedSlots.containsAll(pair)) {
                return "slots " + pair + " do not combine";
            }
        }
        return null;
    }
}
