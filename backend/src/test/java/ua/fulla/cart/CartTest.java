package ua.fulla.cart;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static ua.fulla.CheckoutTestSupport.asBuyer;
import static ua.fulla.CheckoutTestSupport.brand;
import static ua.fulla.CheckoutTestSupport.buyer;
import static ua.fulla.CheckoutTestSupport.publishedProduct;
import static ua.fulla.CheckoutTestSupport.variant;

import io.zonky.test.db.AutoConfigureEmbeddedDatabase;
import jakarta.servlet.http.Cookie;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import ua.fulla.common.GuestToken;

/** The cart (ADR-0029): add / change / remove, the stock limit, prices from the DB, guest → buyer merge. */
@SpringBootTest(properties = "fulla.checkout.enabled=true")
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class CartTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    UUID brand;
    UUID dress;
    UUID dressS;
    UUID dressM;

    @BeforeEach
    void catalogue() {
        brand = brand(jdbc, "Lileya");
        dress = publishedProduct(jdbc, brand, "Сукня", 2400, null);
        dressS = variant(jdbc, dress, "S", 2);
        dressM = variant(jdbc, dress, "M", null);
    }

    @Test
    void guestAddsChangesAndRemovesItems() throws Exception {
        Cookie guest = guestCookie(add(post("/api/cart/items"), dressS, 1)
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.groups[0].brandName").value("Lileya"))
            .andExpect(jsonPath("$.groups[0].items[0].size").value("S"))
            .andExpect(jsonPath("$.groups[0].items[0].priceUah").value(2400))
            .andExpect(jsonPath("$.groups[0].items[0].productUrl").value("https://example.com/p"))
            .andExpect(jsonPath("$.totalUah").value(2400))
            .andExpect(jsonPath("$.itemCount").value(1)));

        // the same size again adds up; another size is another line
        add(post("/api/cart/items").cookie(guest), dressS, 1).andExpect(jsonPath("$.groups[0].items[0].quantity").value(2));
        add(post("/api/cart/items").cookie(guest), dressM, 3).andExpect(jsonPath("$.itemCount").value(5));

        mvc.perform(patch("/api/cart/items/{v}", dressM).cookie(guest).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"quantity\":1}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.totalUah").value(3 * 2400));

        mvc.perform(delete("/api/cart/items/{v}", dressS).cookie(guest).with(csrf()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.groups[0].items.length()").value(1))
            .andExpect(jsonPath("$.totalUah").value(2400));

        // another browser sees an empty cart
        mvc.perform(get("/api/cart")).andExpect(jsonPath("$.groups.length()").value(0))
            .andExpect(jsonPath("$.readyForCheckout").value(false));
    }

    @Test
    void neverMoreThanTheStock() throws Exception {
        add(post("/api/cart/items"), dressS, 3)
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("OUT_OF_STOCK"));
        Cookie guest = guestCookie(add(post("/api/cart/items"), dressS, 2).andExpect(status().isOk()));
        add(post("/api/cart/items").cookie(guest), dressS, 1)
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("OUT_OF_STOCK"));
        mvc.perform(patch("/api/cart/items/{v}", dressS).cookie(guest).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"quantity\":5}"))
            .andExpect(status().isConflict());

        // the stock drops below the cart: the line says how many are left; nothing else to order
        jdbc.sql("UPDATE product_variants SET stock = 1 WHERE id = :v").param("v", dressS).update();
        mvc.perform(get("/api/cart").cookie(guest))
            .andExpect(jsonPath("$.groups[0].items[0].available").value(false))
            .andExpect(jsonPath("$.groups[0].items[0].unavailableReason").value("NOT_ENOUGH_QUANTITY"))
            .andExpect(jsonPath("$.groups[0].items[0].stock").value(1))
            .andExpect(jsonPath("$.readyForCheckout").value(false))
            .andExpect(jsonPath("$.totalUah").value(0));
        // «Зменшити до 1»: available again
        mvc.perform(patch("/api/cart/items/{v}", dressS).cookie(guest).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"quantity\":1}"))
            .andExpect(jsonPath("$.groups[0].items[0].available").value(true))
            .andExpect(jsonPath("$.groups[0].items[0].unavailableReason").doesNotExist())
            .andExpect(jsonPath("$.readyForCheckout").value(true));
    }

    @Test
    void sizeIsRequiredAndQuantityIsChecked() throws Exception {
        mvc.perform(post("/api/cart/items").with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"quantity\":1}"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("SIZE_REQUIRED"));
        add(post("/api/cart/items"), dressM, 0)
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("QUANTITY_INVALID"));
        add(post("/api/cart/items"), dressM, 100).andExpect(jsonPath("$.error.code").value("QUANTITY_INVALID"));
    }

    @Test
    void thePriceAlwaysComesFromTheDatabase() throws Exception {
        // a price in the request is ignored
        Cookie guest = guestCookie(mvc.perform(post("/api/cart/items").with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"variantId\":\"" + dressM + "\",\"quantity\":1,\"priceUah\":1}"))
            .andExpect(jsonPath("$.totalUah").value(2400)));
        jdbc.sql("UPDATE products SET price_uah = 2600 WHERE id = :p").param("p", dress).update();
        mvc.perform(get("/api/cart").cookie(guest)).andExpect(jsonPath("$.totalUah").value(2600));
    }

    @Test
    void aDemoImportCardCantBeAdded() throws Exception {
        jdbc.sql("UPDATE products SET status = 'draft', published_at = NULL WHERE id = :p").param("p", dress).update();
        add(post("/api/cart/items"), dressM, 1)
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("PRODUCT_UNAVAILABLE"));
    }

    @Test
    void aCardHiddenWhileInTheCartIsFlaggedAndLeftOutOfTheSums() throws Exception {
        Cookie guest = guestCookie(add(post("/api/cart/items"), dressM, 2).andExpect(status().isOk()));
        // e.g. the demo import's cap of 300 per source sends the card back to Draft
        jdbc.sql("UPDATE products SET status = 'draft', published_at = NULL WHERE id = :p").param("p", dress).update();
        mvc.perform(get("/api/cart").cookie(guest))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.groups[0].items[0].available").value(false))
            .andExpect(jsonPath("$.groups[0].items[0].unavailableReason").value("WITHDRAWN"))
            .andExpect(jsonPath("$.groups[0].items[0].productUrl").value("https://example.com/p"))
            .andExpect(jsonPath("$.groups[0].items[0].lineTotalUah").value(2 * 2400))
            .andExpect(jsonPath("$.groups[0].subtotalUah").value(0))
            .andExpect(jsonPath("$.totalUah").value(0))
            .andExpect(jsonPath("$.itemCount").value(0))
            .andExpect(jsonPath("$.readyForCheckout").value(false));
        // the quantity of an unavailable line can't be changed; removing it works
        mvc.perform(patch("/api/cart/items/{v}", dressM).cookie(guest).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"quantity\":1}"))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("PRODUCT_UNAVAILABLE"));
        mvc.perform(delete("/api/cart/items/{v}", dressM).cookie(guest).with(csrf()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.groups.length()").value(0));
    }

    @Test
    void eachUnavailableLineSaysWhyAndTheOthersStayOrderable() throws Exception {
        UUID coat = publishedProduct(jdbc, brand, "Пальто", 7000, null);
        UUID coatRedS = variant(jdbc, coat, "S", 2);
        UUID coatBlueM = variant(jdbc, coat, "M", 3);
        jdbc.sql("UPDATE product_variants SET color = 'червоний' WHERE id = :v").param("v", coatRedS).update();
        jdbc.sql("UPDATE product_variants SET color = 'синій' WHERE id = :v").param("v", coatBlueM).update();
        UUID otherBrand = brand(jdbc, "Bevza");
        UUID skirtS = variant(jdbc, publishedProduct(jdbc, otherBrand, "Спідниця", 1800, null), "S", null);

        Cookie guest = guestCookie(add(post("/api/cart/items"), dressS, 1).andExpect(status().isOk()));
        add(post("/api/cart/items").cookie(guest), dressM, 1).andExpect(status().isOk());
        add(post("/api/cart/items").cookie(guest), coatRedS, 1).andExpect(status().isOk());
        add(post("/api/cart/items").cookie(guest), skirtS, 1).andExpect(status().isOk());

        // S of the dress is no longer offered (M is): only that size is missing
        jdbc.sql("UPDATE product_variants SET active = false WHERE id = :v").param("v", dressS).update();
        // the red coat sold out, the blue one is there: the colour is missing
        jdbc.sql("UPDATE product_variants SET stock = 0 WHERE id = :v").param("v", coatRedS).update();
        // Bevza withdrew its consent: it takes no orders now
        jdbc.sql("UPDATE brand_profiles SET consent_given_at = NULL, consent_text = NULL WHERE brand_id = :b").param("b", otherBrand).update();

        mvc.perform(get("/api/cart").cookie(guest))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.groups[0].items[?(@.size == 'S' && @.name == 'Сукня')].unavailableReason")
                .value("SIZE_OUT_OF_STOCK"))
            .andExpect(jsonPath("$.groups[0].items[?(@.size == 'M')].available").value(true))
            .andExpect(jsonPath("$.groups[0].items[?(@.name == 'Пальто')].unavailableReason")
                .value("COLOR_OUT_OF_STOCK"))
            .andExpect(jsonPath("$.groups[1].items[0].unavailableReason").value("BRAND_UNAVAILABLE"))
            // only the available line is counted, and it can be ordered
            .andExpect(jsonPath("$.groups[0].subtotalUah").value(2400))
            .andExpect(jsonPath("$.groups[1].subtotalUah").value(0))
            .andExpect(jsonPath("$.totalUah").value(2400))
            .andExpect(jsonPath("$.itemCount").value(1))
            .andExpect(jsonPath("$.readyForCheckout").value(true));

        // nothing of the dress in stock at all
        jdbc.sql("UPDATE product_variants SET active = false WHERE product_id = :p").param("p", dress).update();
        mvc.perform(get("/api/cart").cookie(guest))
            .andExpect(jsonPath("$.groups[0].items[?(@.name == 'Сукня')].unavailableReason")
                .value(org.hamcrest.Matchers.everyItem(org.hamcrest.Matchers.is("OUT_OF_STOCK"))))
            .andExpect(jsonPath("$.totalUah").value(0))
            .andExpect(jsonPath("$.readyForCheckout").value(false));
    }

    @Test
    void guestCartIsMergedIntoTheBuyersCartAfterLogin() throws Exception {
        UUID buyer = buyer(jdbc);
        // the buyer already has S x1 in the account
        add(post("/api/cart/items").with(asBuyer(buyer)), dressS, 1).andExpect(status().isOk());
        // as a guest in this browser: S x1, M x2
        Cookie guest = guestCookie(add(post("/api/cart/items"), dressS, 1));
        add(post("/api/cart/items").cookie(guest), dressM, 2).andExpect(status().isOk());

        // after login the first cart call merges them
        mvc.perform(get("/api/cart").cookie(guest).with(asBuyer(buyer)))
            .andExpect(jsonPath("$.groups[0].items.length()").value(2))
            .andExpect(jsonPath("$.itemCount").value(4));
        // once: the guest cart is gone, a second call changes nothing
        mvc.perform(get("/api/cart").cookie(guest).with(asBuyer(buyer))).andExpect(jsonPath("$.itemCount").value(4));
        mvc.perform(get("/api/cart").cookie(guest)).andExpect(jsonPath("$.itemCount").value(0));
        assertThat(jdbc.sql("SELECT count(*) FROM carts WHERE buyer_id = :b").param("b", buyer)
            .query(Integer.class).single()).isEqualTo(1);
    }

    @Test
    void changesNeedTheCsrfHeader() throws Exception {
        mvc.perform(post("/api/cart/items").contentType(MediaType.APPLICATION_JSON)
                .content("{\"variantId\":\"" + dressM + "\",\"quantity\":1}"))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.error.code").value("FORBIDDEN"));
    }

    private ResultActions add(MockHttpServletRequestBuilder request, UUID variantId, int quantity) throws Exception {
        return mvc.perform(request.with(csrf()).contentType(MediaType.APPLICATION_JSON)
            .content("{\"variantId\":\"" + variantId + "\",\"quantity\":" + quantity + "}"));
    }

    private static Cookie guestCookie(ResultActions result) {
        String header = result.andReturn().getResponse().getHeader("Set-Cookie");
        assertThat(header).startsWith(GuestToken.COOKIE + "=").contains("HttpOnly").contains("SameSite=Lax");
        return new Cookie(GuestToken.COOKIE, header.substring(GuestToken.COOKIE.length() + 1, header.indexOf(';')));
    }
}
