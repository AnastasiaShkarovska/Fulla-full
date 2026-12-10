package ua.fulla.tryon;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

/** The FULLA category → the garment type a try-on model needs (ADR-0030, ADR-0019). */
class GarmentTypeTest {

    @Test
    void topsAreUpperBody() {
        for (String category : new String[] {"tops", "shirts", "knitwear", "jackets", "outerwear"}) {
            assertThat(GarmentType.ofCategory(category)).as(category).contains(GarmentType.UPPER);
        }
    }

    @Test
    void trousersSkirtsAndShortsAreLowerBody() {
        for (String category : new String[] {"trousers", "skirts", "shorts"}) {
            assertThat(GarmentType.ofCategory(category)).as(category).contains(GarmentType.LOWER);
        }
    }

    @Test
    void dressesAndJumpsuitsAreOnePiece() {
        assertThat(GarmentType.ofCategory("dresses")).contains(GarmentType.FULL);
        assertThat(GarmentType.ofCategory("jumpsuits")).contains(GarmentType.FULL);
    }

    @Test
    void suitsHomewearOtherAndUnknownHaveNoType() {
        for (String category : new String[] {"suits", "home", "other", "", "Dresses"}) {
            assertThat(GarmentType.ofCategory(category)).as(category).isEmpty();
        }
        assertThat(GarmentType.ofCategory(null)).isEmpty();
    }
}
