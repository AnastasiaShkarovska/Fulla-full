package ua.fulla.products;

import java.util.UUID;

/**
 * A Published card's name, category, colour, material and photo for the virtual try-on
 * (ADR-0030): its own uploaded image ({@code photoImageId}) or an external https URL
 * ({@code photoUrl}, «Фото 1» — the main photo), exactly one of them. {@code category} is the
 * card's key from {@code products.category} (ADR-0019), e.g. {@code dresses}; {@code color} is
 * the name of its first colour and {@code material} its material text, both null when unknown.
 */
public record PublishedPhoto(UUID id, String name, String category, String color, String material,
        UUID photoImageId, String photoUrl) {}
