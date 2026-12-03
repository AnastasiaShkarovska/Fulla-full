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

    /**
     * Item ID → slot (look, neck, hand, eyes, head). One item per slot; different slots
     * combine, except a ready-made look (slot "look": one static picture of a dressed hedgehog),
     * which is always worn alone.
     */
    static final Map<String, String> SLOTS = slots();

    /** More IDs than this is never a valid set (there are only so many slots). */
    static final int MAX_ITEMS = 10;

    /** The slot of the ready-made looks: such an item is the whole set. */
    static final String LOOK = "look";

    private AvatarCatalog() {}

    private static Map<String, String> slots() {
        Map<String, String> slots = new LinkedHashMap<>();
        slots.put("beanie-hat", "head");
        slots.put("bow", "head");
        slots.put("crown", "head");
        slots.put("mushroom-hat", "head");
        slots.put("wizard-hat", "head");
        slots.put("headphones", "head");
        slots.put("cap", "head");
        slots.put("sunglasses", "eyes");
        slots.put("fulla-hedgehog-hoodie", "look");
        slots.put("heart-glasses", "eyes");
        slots.put("scarf", "neck");
        slots.put("coffee", "hand");
        slots.put("magic-wand", "hand");
        slots.put("fulla-hedgehog-dino", "look");
        slots.put("fulla-hedgehog-bear-hoodie", "look");
        slots.put("fulla-hedgehog-sneakers", "look");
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
            if (LOOK.equals(slot) && itemIds.size() > 1) {
                return "a ready-made look is worn alone: " + id;
            }
        }
        return null;
    }

    /**
     * The stored set without IDs that are no longer in the catalogue (hoodie-bear, hoodie-frog, hoodie-fulla): read
     * as if they were not there; the next save drops them.
     */
    static List<String> known(List<String> storedIds) {
        return storedIds.stream().filter(SLOTS::containsKey).toList();
    }
}
