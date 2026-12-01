package ua.fulla.catalogimport;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;

/** One reading of the stock status for schema.org, Google Merchant feeds and the like. */
class AvailabilityTest {

    @ParameterizedTest
    @ValueSource(strings = {
        "https://schema.org/InStock", "http://schema.org/InStock", "InStock", "in_stock", "in stock",
        "https://schema.org/LimitedAvailability", "LimitedAvailability", "limited_availability",
        "https://schema.org/PreOrder", "preorder", "pre-order", "PreSale", "BackOrder", "backorder",
        "OnlineOnly"})
    void whatCanBeOrderedIsAvailable(String status) {
        assertThat(Availability.isAvailable(status)).isTrue();
    }

    @ParameterizedTest
    @ValueSource(strings = {
        "https://schema.org/OutOfStock", "OutOfStock", "out_of_stock", "out of stock", "SoldOut",
        "https://schema.org/Discontinued", "InStoreOnly", "something else"})
    void whatCantBeOrderedIsNotAvailable(String status) {
        assertThat(Availability.isAvailable(status)).isFalse();
    }

    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = {"  "})
    void noStatusAtAllIsAvailable(String status) {
        assertThat(Availability.isAvailable(status)).isTrue();
    }
}
