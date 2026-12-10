package ua.fulla.tryon;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.util.Random;
import org.junit.jupiter.api.Test;
import ua.fulla.tryon.TryOnImages.Box;

/**
 * The picture work around the try-on model (ADR-0030): the 3:4 cut around the person (never a
 * blind crop), the result back in its place in the original size, the original head over it, and
 * the product photo without its white margins.
 */
class TryOnImagesTest {

    static final Color BACKGROUND = new Color(0xee, 0xee, 0xe8);
    static final Color HEAD = new Color(0xd8, 0xa0, 0x80);
    static final Color BODY = new Color(0x30, 0x40, 0x90);

    /**
     * A full-length «person» on a plain background: a head (a circle 60 wide) and below it
     * shoulders and a body 180 wide, legs down to y = 1100.
     */
    static BufferedImage person(int width, int height, int centreX) {
        BufferedImage image = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = image.createGraphics();
        g.setColor(BACKGROUND);
        g.fillRect(0, 0, width, height);
        g.setColor(HEAD);
        g.fillOval(centreX - 30, 100, 60, 80);
        g.fillRect(centreX - 12, 175, 24, 25);
        g.setColor(BODY);
        g.fillRect(centreX - 90, 200, 180, 450);
        g.fillRect(centreX - 70, 650, 60, 450);
        g.fillRect(centreX + 10, 650, 60, 450);
        g.dispose();
        return image;
    }

    @Test
    void findsThePersonAndTheirHeadOnAPlainBackground() {
        TryOnImages.Silhouette silhouette = TryOnImages.silhouette(person(800, 1200, 400));
        assertThat(silhouette).isNotNull();
        Box p = silhouette.person();
        // 310..490 × 100..1100, within the analysis copy's rounding (1200/256 ≈ 5 px).
        assertThat(p.x()).isCloseTo(310, within(12));
        assertThat(p.y()).isCloseTo(100, within(12));
        assertThat(p.x() + p.width()).isCloseTo(490, within(12));
        assertThat(p.y() + p.height()).isCloseTo(1100, within(12));

        Box head = silhouette.head();
        assertThat(head).isNotNull();
        // Covers the face (centre 400,140), centred on it, and ends above the shoulders (y 200).
        assertThat(head.x()).isLessThan(372);
        assertThat(head.x() + head.width()).isGreaterThan(428);
        assertThat(head.x() + head.width() / 2.0).isCloseTo(400, within(10.0));
        assertThat(head.y()).isLessThanOrEqualTo(105);
        assertThat(head.y() + head.height()).isBetween(160, 205);
    }

    @Test
    void theCutIsThreeByFourAroundThePersonWithTenPercentToSpare() {
        Box person = new Box(310, 100, 180, 1000);
        Box crop = TryOnImages.cropBox(person, 800, 1200);
        assertThat(crop.width() * 4).isCloseTo(crop.height() * 3, within(4));
        // 10% above and below the person (1000 → 1200 high), the width from 3:4, centred on them.
        assertThat(crop.height()).isEqualTo(1200);
        assertThat(crop.y()).isEqualTo(0);
        assertThat(crop.x() + crop.width() / 2).isCloseTo(400, within(2));
        assertThat(crop.x()).isLessThanOrEqualTo(310 - 18);
        assertThat(crop.x() + crop.width()).isGreaterThanOrEqualTo(490 + 18);
    }

    @Test
    void aPersonFillingATallPhotoIsNeverCutTheCutIsPaddedInstead() {
        // 600×1200 (1:2), the person from top to bottom: a 3:4 cut of the photo would lose the
        // head or the feet; ours is wider than the photo and padded on both sides.
        Box person = new Box(250, 10, 100, 1180);
        Box crop = TryOnImages.cropBox(person, 600, 1200);
        assertThat(crop.y()).isLessThanOrEqualTo(10);
        assertThat(crop.y() + crop.height()).isGreaterThanOrEqualTo(1190);
        assertThat(crop.width()).isGreaterThan(600);
        assertThat(crop.x()).isNegative();
        assertThat(crop.x() + crop.width()).isGreaterThan(600);
    }

    @Test
    void noMarginIsInventedPastAnEdgeThatCutsThePerson() {
        // A 3:4 photo, the person from the top to the very bottom (legs cut by the frame): the
        // cut is the photo itself, no background band is added below the legs.
        Box person = new Box(144, 0, 432, 1024);
        assertThat(TryOnImages.cropBox(person, 768, 1024)).isEqualTo(new Box(0, 0, 768, 1024));
    }

    @Test
    void withoutAPlainBackgroundNothingIsCutTheWholePhotoIsPadded() {
        BufferedImage noise = new BufferedImage(400, 600, BufferedImage.TYPE_INT_RGB);
        Random random = new Random(1);
        for (int y = 0; y < 600; y++) {
            for (int x = 0; x < 400; x++) {
                noise.setRGB(x, y, random.nextInt(0xffffff));
            }
        }
        assertThat(TryOnImages.silhouette(noise)).isNull();
        Box crop = TryOnImages.cropBox(null, 400, 600);
        // 400×600 is 2:3: padded to 450×600, all of the photo inside.
        assertThat(crop).isEqualTo(new Box(-25, 0, 450, 600));
    }

    @Test
    void theModelGetsSevenSixtyEightByTenTwentyFour() {
        TryOnImages.PreparedPerson prepared = TryOnImages.preparePerson(
            TryOnImages.png(person(800, 1200, 400)));
        assertThat(prepared).isNotNull();
        BufferedImage input = TryOnImages.decode(prepared.modelInput());
        assertThat(input.getWidth()).isEqualTo(768);
        assertThat(input.getHeight()).isEqualTo(1024);
        assertThat(prepared.head()).isNotNull();
    }

    @Test
    void theResultGoesBackInPlaceInTheOriginalSizeWithTheOriginalHead() {
        BufferedImage original = person(1000, 1200, 300);
        TryOnImages.PreparedPerson prepared = TryOnImages.preparePerson(TryOnImages.png(original));
        // The «model» paints everything red.
        BufferedImage red = new BufferedImage(768, 1024, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = red.createGraphics();
        g.setColor(Color.RED);
        g.fillRect(0, 0, 768, 1024);
        g.dispose();

        TryOnProvider.Result result = TryOnImages.composeBack(prepared,
            new TryOnProvider.Result("image/png", TryOnImages.png(red)));

        assertThat(result.contentType()).isEqualTo("image/jpeg");
        BufferedImage out = TryOnImages.decode(result.bytes());
        assertThat(out.getWidth()).isEqualTo(1000);
        assertThat(out.getHeight()).isEqualTo(1200);
        // The clothes come from the model…
        assertThat(near(out.getRGB(300, 400), Color.RED)).isTrue();
        assertThat(near(out.getRGB(300, 900), Color.RED)).isTrue();
        // …the face from the original photo…
        assertThat(near(out.getRGB(300, 140), HEAD)).isTrue();
        // …and outside the cut the photo is untouched.
        Box crop = prepared.crop();
        assertThat(crop.x() + crop.width()).isLessThan(950);
        assertThat(near(out.getRGB(990, 600), BACKGROUND)).isTrue();
        // At the cut's inner edge the two blend (no hard seam).
        int edge = crop.x() + crop.width() - 2;
        assertThat(near(out.getRGB(edge, 600), Color.RED)).isFalse();
    }

    @Test
    void theHeadEdgeIsSoft() {
        assertThat(TryOnImages.headAlpha(0)).isEqualTo(1);
        assertThat(TryOnImages.headAlpha(0.75)).isEqualTo(1);
        assertThat(TryOnImages.headAlpha(0.9)).isBetween(0.0, 1.0).isNotIn(0.0, 1.0);
        assertThat(TryOnImages.headAlpha(0.85)).isGreaterThan(TryOnImages.headAlpha(0.95));
        assertThat(TryOnImages.headAlpha(1)).isEqualTo(0);
    }

    @Test
    void theProductIsTrimmedOfItsWhiteMarginsAndCentredOnThreeByFour() {
        BufferedImage photo = new BufferedImage(1000, 1000, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = photo.createGraphics();
        g.setColor(Color.WHITE);
        g.fillRect(0, 0, 1000, 1000);
        g.setColor(BODY);
        g.fillRect(100, 600, 200, 300);
        g.dispose();

        BufferedImage prepared = TryOnImages.decode(TryOnImages.prepareGarment(TryOnImages.png(photo)));

        assertThat(prepared.getWidth()).isEqualTo(768);
        assertThat(prepared.getHeight()).isEqualTo(1024);
        Box item = TryOnImages.nonWhite(prepared);
        // 200×300 keeps its 2:3 (not stretched to 3:4), fills the height with 5% to spare, centred.
        assertThat(item.height()).isCloseTo((int) (1024 / 1.1), within(6));
        assertThat(item.width() / (double) item.height()).isCloseTo(2 / 3.0, within(0.02));
        assertThat(item.x() + item.width() / 2).isCloseTo(384, within(3));
        assertThat(item.y() + item.height() / 2).isCloseTo(512, within(3));
    }

    @Test
    void anUnreadablePhotoIsLeftAsItIs() {
        byte[] webp = {'R', 'I', 'F', 'F', 0, 0, 0, 0, 'W', 'E', 'B', 'P'};
        assertThat(TryOnImages.preparePerson(webp)).isNull();
        assertThat(TryOnImages.prepareGarment(webp)).isSameAs(webp);
        TryOnProvider.Result webpResult = new TryOnProvider.Result("image/webp", webp);
        TryOnImages.PreparedPerson prepared = TryOnImages.preparePerson(TryOnImages.png(person(400, 600, 200)));
        assertThat(TryOnImages.composeBack(prepared, webpResult)).isSameAs(webpResult);
    }

    private static boolean near(int rgb, Color color) {
        return TryOnImages.distance(rgb, color.getRGB()) < 30;
    }
}
