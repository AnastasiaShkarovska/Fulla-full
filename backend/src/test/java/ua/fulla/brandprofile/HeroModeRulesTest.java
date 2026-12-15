package ua.fulla.brandprofile;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import ua.fulla.common.ApiException;

/** ADR-0032: which photos a mode needs, counted as they will be after the save. */
class HeroModeRulesTest {

    private static BrandProfile stored(String mode, String photo, String photo2) {
        return new BrandProfile(UUID.randomUUID(), null, "Brand", null, null, null, null, null, null, null, null,
            null, photo, mode, photo2, Instant.now(), Instant.now());
    }

    @Test
    void autoNeedsNothing() {
        assertThatCode(() -> BrandProfileService.checkHeroModeHasPhotos(stored("PAIR", null, null), HeroMode.AUTO,
            null, null)).doesNotThrowAnyException();
        assertThatCode(() -> BrandProfileService.checkHeroModeHasPhotos(stored("AUTO", "https://a", null), null,
            "", "")).doesNotThrowAnyException();
    }

    @Test
    void wideTakesTheStoredPhotoWhenNoneIsSent() {
        assertThatCode(() -> BrandProfileService.checkHeroModeHasPhotos(stored("AUTO", "https://a", null),
            HeroMode.WIDE, null, null)).doesNotThrowAnyException();
        assertThatThrownBy(() -> BrandProfileService.checkHeroModeHasPhotos(stored("AUTO", "https://a", null),
            HeroMode.WIDE, "", null))
            .isInstanceOfSatisfying(ApiException.class,
                e -> assertThat(e.fields()).containsOnlyKeys("heroPhotoUrl"));
    }

    @Test
    void pairNeedsBoth() {
        assertThatThrownBy(() -> BrandProfileService.checkHeroModeHasPhotos(stored("WIDE", "https://a", null),
            HeroMode.PAIR, null, null))
            .isInstanceOfSatisfying(ApiException.class,
                e -> assertThat(e.fields()).containsOnlyKeys("heroPhotoUrl2"));
        assertThatCode(() -> BrandProfileService.checkHeroModeHasPhotos(stored("WIDE", "https://a", null),
            HeroMode.PAIR, null, "https://b")).doesNotThrowAnyException();
        // the stored mode counts when none is sent: clearing a PAIR photo is refused
        assertThatThrownBy(() -> BrandProfileService.checkHeroModeHasPhotos(stored("PAIR", "https://a", "https://b"),
            null, null, ""))
            .isInstanceOf(ApiException.class);
    }

    @Test
    void parsesTheThreeModesOnly() {
        assertThat(HeroMode.parse("wide")).isEqualTo(HeroMode.WIDE);
        assertThat(HeroMode.parse(" PAIR ")).isEqualTo(HeroMode.PAIR);
        assertThat(HeroMode.parse("BIG")).isNull();
        assertThat(HeroMode.parse(null)).isNull();
    }
}
