package ua.fulla.tryon;

import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.Arrays;
import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.ImageOutputStream;

/**
 * The picture work around a try-on model (ADR-0030), with Java2D only (no library, no service):
 * <ol>
 *   <li>{@link #preparePerson}: find the person on the buyer's photo (the silhouette against a
 *       plain background), cut a 3:4 area around them with ~10% to spare — never a blind centre
 *       crop — and scale it to the model's 768×1024;</li>
 *   <li>{@link #composeBack}: scale the model's picture back, put it into the same place of the
 *       original photo (original size, the person never cut), and bring back the original head
 *       (face and hair) with a soft edge, so that only the clothes change;</li>
 *   <li>{@link #prepareGarment}: trim the white background around the product and centre it on a
 *       white 3:4 canvas, so the model does not stretch it.</li>
 * </ol>
 * A photo ImageIO can't read (WEBP) is left as it is.
 */
final class TryOnImages {

    static final int MODEL_WIDTH = 768;
    static final int MODEL_HEIGHT = 1024;
    /** Space around the person, of their width and height. */
    static final double MARGIN = 0.10;
    /** The silhouette is looked for on a copy at most this big (long side). */
    static final int ANALYSIS_SIDE = 256;
    /** Colour distance from the background that counts as the person. */
    static final int FOREGROUND_DISTANCE = 40;

    private TryOnImages() {
    }

    /** An area in pixels; it may reach outside the image (that part is padded). */
    record Box(int x, int y, int width, int height) {}

    /** What was found on the buyer's photo: the person and their head; null = not found. */
    record Silhouette(Box person, Box head) {}

    /**
     * The buyer's photo ready for the model, and what is needed to put the result back.
     *
     * @param crop       the 3:4 area of the original that {@code modelInput} shows
     * @param head       the head to bring back from the original; null = unknown
     * @param modelInput PNG, 768×1024
     */
    record PreparedPerson(BufferedImage original, Box crop, Box head, Color background, byte[] modelInput) {}

    // ---------- the buyer's photo ----------

    /** Null when the photo can't be decoded (WEBP): then it goes to the model as it is. */
    static PreparedPerson preparePerson(byte[] bytes) {
        BufferedImage original = decode(bytes);
        if (original == null) {
            return null;
        }
        Color background = borderColor(original);
        Silhouette silhouette = silhouette(original);
        Box crop = cropBox(silhouette == null ? null : silhouette.person(), original.getWidth(),
            original.getHeight());
        BufferedImage input = scale(cut(original, crop, background), MODEL_WIDTH, MODEL_HEIGHT);
        return new PreparedPerson(original, crop, silhouette == null ? null : silhouette.head(), background,
            png(input));
    }

    /**
     * The 3:4 area to send: the person with {@link #MARGIN} around them, widened or heightened to
     * 3:4 around their centre, then moved inside the photo where it fits. Without a person, the
     * whole photo padded to 3:4 — nothing is cut.
     */
    static Box cropBox(Box person, int imageWidth, int imageHeight) {
        double x;
        double y;
        double width;
        double height;
        if (person == null) {
            x = 0;
            y = 0;
            width = imageWidth;
            height = imageHeight;
        } else {
            // The margin only where the person does not touch the photo's edge: past an edge that
            // cuts them (legs at the bottom) there is nothing to show, and padding would invent it.
            double mx = person.width() * MARGIN;
            double my = person.height() * MARGIN;
            int slackX = Math.max(1, imageWidth / 100);
            int slackY = Math.max(1, imageHeight / 100);
            double left = person.x() <= slackX ? 0 : mx;
            double right = person.x() + person.width() >= imageWidth - slackX ? 0 : mx;
            double top = person.y() <= slackY ? 0 : my;
            double bottom = person.y() + person.height() >= imageHeight - slackY ? 0 : my;
            x = person.x() - left;
            y = person.y() - top;
            width = person.width() + left + right;
            height = person.height() + top + bottom;
        }
        if (width * 4 < height * 3) {
            double wider = height * 3 / 4;
            x -= (wider - width) / 2;
            width = wider;
        } else {
            double taller = width * 4 / 3;
            y -= (taller - height) / 2;
            height = taller;
        }
        int w = (int) Math.round(width);
        int h = (int) Math.round(height);
        return new Box(inside((int) Math.round(x), w, imageWidth), inside((int) Math.round(y), h, imageHeight), w, h);
    }

    /** Moves [pos, pos+size) inside [0, limit) if it fits; if not, centres it (padding both sides). */
    private static int inside(int pos, int size, int limit) {
        if (size >= limit) {
            return (limit - size) / 2;
        }
        return Math.max(0, Math.min(pos, limit - size));
    }

    /**
     * The person and their head, found as what differs from the photo's border colour. Null when
     * the background is not plain enough to tell (then nothing is cut, see {@link #cropBox}).
     */
    static Silhouette silhouette(BufferedImage image) {
        double scale = Math.min(1.0, ANALYSIS_SIDE / (double) Math.max(image.getWidth(), image.getHeight()));
        int w = Math.max(1, (int) Math.round(image.getWidth() * scale));
        int h = Math.max(1, (int) Math.round(image.getHeight() * scale));
        BufferedImage small = scale(image, w, h);
        int[] rgb = small.getRGB(0, 0, w, h, null, 0, w);
        int background = medianBorder(rgb, w, h);
        if (borderShareNear(rgb, w, h, background) < 0.6) {
            return null;
        }
        boolean[] fg = new boolean[w * h];
        int[] rows = new int[h];
        int[] cols = new int[w];
        int total = 0;
        for (int yy = 0; yy < h; yy++) {
            for (int xx = 0; xx < w; xx++) {
                if (distance(rgb[yy * w + xx], background) > FOREGROUND_DISTANCE) {
                    fg[yy * w + xx] = true;
                    rows[yy]++;
                    cols[xx]++;
                    total++;
                }
            }
        }
        if (total > 0.9 * w * h || total < 0.01 * w * h) {
            return null;
        }
        int top = firstAtLeast(rows, Math.max(2, (int) (0.02 * w)));
        int bottom = lastAtLeast(rows, Math.max(2, (int) (0.02 * w)));
        int left = firstAtLeast(cols, Math.max(2, (int) (0.01 * h)));
        int right = lastAtLeast(cols, Math.max(2, (int) (0.01 * h)));
        if (top < 0 || left < 0 || bottom - top < 0.1 * h || right - left < 0.05 * w) {
            return null;
        }
        Box person = new Box(left, top, right - left + 1, bottom - top + 1);
        Box head = head(fg, w, person);
        return new Silhouette(back(person, scale), head == null ? null : back(head, scale));
    }

    /**
     * The head from the top of the silhouette: its width is the widest row of the top 10%; the
     * shoulders are the first row below at least 1.6 times as wide; the chin is about 3/4 of the
     * way from the top of the head to the shoulders. Without visible shoulders: 13% of the height
     * (a full-length photo). The box is widened a little for the hair.
     */
    private static Box head(boolean[] fg, int w, Box person) {
        int top = person.y();
        int height = person.height();
        int[] count = new int[height];
        for (int i = 0; i < height; i++) {
            for (int xx = person.x(); xx < person.x() + person.width(); xx++) {
                if (fg[(top + i) * w + xx]) {
                    count[i]++;
                }
            }
        }
        int headRows = Math.max(1, (int) (0.10 * height));
        int headWidth = Arrays.stream(count, 0, headRows).max().orElse(0);
        if (headWidth == 0) {
            return null;
        }
        int chin = (int) (0.13 * height);
        for (int i = headRows; i < (int) (0.40 * height); i++) {
            if (count[i] >= 1.6 * headWidth) {
                chin = (int) Math.round(i / 1.35);
                break;
            }
        }
        chin = Math.max(chin, headRows);
        long sumX = 0;
        long n = 0;
        for (int i = 0; i <= chin && i < height; i++) {
            for (int xx = person.x(); xx < person.x() + person.width(); xx++) {
                if (fg[(top + i) * w + xx]) {
                    sumX += xx;
                    n++;
                }
            }
        }
        if (n == 0) {
            return null;
        }
        double centre = sumX / (double) n;
        double half = headWidth * 0.5 * 1.25 + 1;
        double extra = chin * 0.08;
        return new Box((int) Math.round(centre - half), (int) Math.round(top - extra), (int) Math.round(2 * half),
            (int) Math.round(chin + 2 * extra));
    }

    // ---------- the model's picture back into the photo ----------

    /**
     * The model's picture in the original photo: scaled to the crop, put in its place with a soft
     * edge (where the crop lies inside the photo), then the original head over it with a soft
     * edge. JPEG in the photo's own size. The picture as it is when it can't be decoded (WEBP).
     */
    static TryOnProvider.Result composeBack(PreparedPerson prepared, TryOnProvider.Result modelResult) {
        BufferedImage result = decode(modelResult.bytes());
        if (result == null) {
            return modelResult;
        }
        BufferedImage out = compose(prepared.original(), result, prepared.crop(), prepared.head());
        return new TryOnProvider.Result("image/jpeg", jpeg(out));
    }

    static BufferedImage compose(BufferedImage original, BufferedImage result, Box crop, Box head) {
        int w = original.getWidth();
        int h = original.getHeight();
        int[] orig = rgb(original).getRGB(0, 0, w, h, null, 0, w);
        int[] out = orig.clone();
        BufferedImage scaled = scale(result, crop.width(), crop.height());
        int[] res = scaled.getRGB(0, 0, crop.width(), crop.height(), null, 0, crop.width());
        double feather = Math.max(1, 0.03 * Math.min(crop.width(), crop.height()));
        int x0 = Math.max(0, crop.x());
        int y0 = Math.max(0, crop.y());
        int x1 = Math.min(w, crop.x() + crop.width());
        int y1 = Math.min(h, crop.y() + crop.height());
        for (int y = y0; y < y1; y++) {
            for (int x = x0; x < x1; x++) {
                // Feather only the crop's edges that are inside the photo (no seam there).
                double d = Double.MAX_VALUE;
                if (crop.x() > 0) {
                    d = Math.min(d, x - crop.x());
                }
                if (crop.y() > 0) {
                    d = Math.min(d, y - crop.y());
                }
                if (crop.x() + crop.width() < w) {
                    d = Math.min(d, crop.x() + crop.width() - 1 - x);
                }
                if (crop.y() + crop.height() < h) {
                    d = Math.min(d, crop.y() + crop.height() - 1 - y);
                }
                double a = Math.min(1, d / feather);
                int r = res[(y - crop.y()) * crop.width() + (x - crop.x())];
                out[y * w + x] = blend(orig[y * w + x], r, a);
            }
        }
        if (head != null) {
            restoreHead(orig, out, w, h, head);
        }
        BufferedImage image = new BufferedImage(w, h, BufferedImage.TYPE_INT_RGB);
        image.setRGB(0, 0, w, h, out, 0, w);
        return image;
    }

    /** The original head over the result: fully inside 75% of the ellipse, fading out to its edge. */
    private static void restoreHead(int[] orig, int[] out, int w, int h, Box head) {
        double cx = head.x() + head.width() / 2.0;
        double cy = head.y() + head.height() / 2.0;
        double rx = head.width() / 2.0;
        double ry = head.height() / 2.0;
        for (int y = Math.max(0, head.y()); y < Math.min(h, head.y() + head.height()); y++) {
            for (int x = Math.max(0, head.x()); x < Math.min(w, head.x() + head.width()); x++) {
                double dx = (x - cx) / rx;
                double dy = (y - cy) / ry;
                double r = Math.sqrt(dx * dx + dy * dy);
                double a = headAlpha(r);
                if (a > 0) {
                    out[y * w + x] = blend(out[y * w + x], orig[y * w + x], a);
                }
            }
        }
    }

    /** 1 up to 0.75 of the radius, a smooth fall to 0 at the edge. */
    static double headAlpha(double r) {
        if (r <= 0.75) {
            return 1;
        }
        if (r >= 1) {
            return 0;
        }
        double t = (1 - r) / 0.25;
        return t * t * (3 - 2 * t);
    }

    // ---------- the product's photo ----------

    /**
     * The product without its white margins, centred with 5% to spare on a white 3:4 canvas of
     * 768×1024 (PNG). The bytes as they are when they can't be decoded or are all white.
     */
    static byte[] prepareGarment(byte[] bytes) {
        BufferedImage image = decode(bytes);
        if (image == null) {
            return bytes;
        }
        Box item = nonWhite(image);
        if (item == null) {
            return bytes;
        }
        int padX = (int) Math.round(item.width() * 0.05);
        int padY = (int) Math.round(item.height() * 0.05);
        int width = item.width() + 2 * padX;
        int height = item.height() + 2 * padY;
        double scale = Math.min(MODEL_WIDTH / (double) width, MODEL_HEIGHT / (double) height);
        int dw = Math.max(1, (int) Math.round(item.width() * scale));
        int dh = Math.max(1, (int) Math.round(item.height() * scale));
        BufferedImage piece = scale(image.getSubimage(item.x(), item.y(), item.width(), item.height()), dw, dh);
        BufferedImage canvas = new BufferedImage(MODEL_WIDTH, MODEL_HEIGHT, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = canvas.createGraphics();
        try {
            g.setColor(Color.WHITE);
            g.fillRect(0, 0, MODEL_WIDTH, MODEL_HEIGHT);
            g.drawImage(piece, (MODEL_WIDTH - dw) / 2, (MODEL_HEIGHT - dh) / 2, null);
        } finally {
            g.dispose();
        }
        return png(canvas);
    }

    /** The area that is not (near) white; null if all is white. */
    static Box nonWhite(BufferedImage image) {
        int w = image.getWidth();
        int h = image.getHeight();
        int[] rgb = image.getRGB(0, 0, w, h, null, 0, w);
        int left = w;
        int right = -1;
        int top = h;
        int bottom = -1;
        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                int p = rgb[y * w + x];
                int r = (p >> 16) & 0xff;
                int g = (p >> 8) & 0xff;
                int b = p & 0xff;
                if (Math.min(r, Math.min(g, b)) < 235 || Math.max(r, Math.max(g, b)) - Math.min(r, Math.min(g, b)) > 20) {
                    left = Math.min(left, x);
                    right = Math.max(right, x);
                    top = Math.min(top, y);
                    bottom = Math.max(bottom, y);
                }
            }
        }
        return right < 0 ? null : new Box(left, top, right - left + 1, bottom - top + 1);
    }

    // ---------- helpers ----------

    /** The image as plain RGB (transparency over white); null when ImageIO can't read it. */
    static BufferedImage decode(byte[] bytes) {
        if (bytes == null || bytes.length == 0) {
            return null;
        }
        try {
            BufferedImage image = ImageIO.read(new ByteArrayInputStream(bytes));
            return image == null ? null : rgb(image);
        } catch (IOException | RuntimeException e) {
            return null;
        }
    }

    private static BufferedImage rgb(BufferedImage image) {
        if (image.getType() == BufferedImage.TYPE_INT_RGB) {
            return image;
        }
        BufferedImage copy = new BufferedImage(image.getWidth(), image.getHeight(), BufferedImage.TYPE_INT_RGB);
        Graphics2D g = copy.createGraphics();
        try {
            g.setColor(Color.WHITE);
            g.fillRect(0, 0, image.getWidth(), image.getHeight());
            g.drawImage(image, 0, 0, null);
        } finally {
            g.dispose();
        }
        return copy;
    }

    /** The crop of the photo; what lies outside the photo is the background colour. */
    private static BufferedImage cut(BufferedImage original, Box box, Color background) {
        BufferedImage canvas = new BufferedImage(box.width(), box.height(), BufferedImage.TYPE_INT_RGB);
        Graphics2D g = canvas.createGraphics();
        try {
            g.setColor(background);
            g.fillRect(0, 0, box.width(), box.height());
            g.drawImage(original, -box.x(), -box.y(), null);
        } finally {
            g.dispose();
        }
        return canvas;
    }

    /** Good-quality scaling: halves step by step while shrinking more than 2×, then bicubic. */
    static BufferedImage scale(BufferedImage image, int width, int height) {
        BufferedImage current = rgb(image);
        while (current.getWidth() / 2 >= width && current.getHeight() / 2 >= height) {
            current = draw(current, current.getWidth() / 2, current.getHeight() / 2);
        }
        if (current.getWidth() == width && current.getHeight() == height) {
            return current;
        }
        return draw(current, width, height);
    }

    private static BufferedImage draw(BufferedImage image, int width, int height) {
        BufferedImage out = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = out.createGraphics();
        try {
            g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
            g.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
            g.drawImage(image, 0, 0, width, height, null);
        } finally {
            g.dispose();
        }
        return out;
    }

    private static Color borderColor(BufferedImage image) {
        BufferedImage small = scale(image, Math.max(1, Math.min(image.getWidth(), 64)),
            Math.max(1, Math.min(image.getHeight(), 64)));
        int w = small.getWidth();
        int h = small.getHeight();
        return new Color(medianBorder(small.getRGB(0, 0, w, h, null, 0, w), w, h));
    }

    /**
     * The top row and the left and right columns — not the bottom one: a photo usually cuts the
     * person at the bottom (the legs), so it is often clothes, not background.
     */
    private static int[] border(int[] rgb, int w, int h) {
        int[] out = new int[w + 2 * h];
        int n = 0;
        for (int x = 0; x < w; x++) {
            out[n++] = rgb[x];
        }
        for (int y = 0; y < h; y++) {
            out[n++] = rgb[y * w];
            out[n++] = rgb[y * w + w - 1];
        }
        return out;
    }

    private static int medianBorder(int[] rgb, int w, int h) {
        int[] border = border(rgb, w, h);
        int[] r = new int[border.length];
        int[] g = new int[border.length];
        int[] b = new int[border.length];
        for (int i = 0; i < border.length; i++) {
            r[i] = (border[i] >> 16) & 0xff;
            g[i] = (border[i] >> 8) & 0xff;
            b[i] = border[i] & 0xff;
        }
        Arrays.sort(r);
        Arrays.sort(g);
        Arrays.sort(b);
        int m = border.length / 2;
        return (r[m] << 16) | (g[m] << 8) | b[m];
    }

    private static double borderShareNear(int[] rgb, int w, int h, int color) {
        int[] border = border(rgb, w, h);
        int near = 0;
        for (int p : border) {
            if (distance(p, color) <= FOREGROUND_DISTANCE) {
                near++;
            }
        }
        return near / (double) border.length;
    }

    static double distance(int a, int b) {
        int dr = ((a >> 16) & 0xff) - ((b >> 16) & 0xff);
        int dg = ((a >> 8) & 0xff) - ((b >> 8) & 0xff);
        int db = (a & 0xff) - (b & 0xff);
        return Math.sqrt(dr * dr + dg * dg + db * db);
    }

    /** {@code a} of {@code over} on {@code base}. */
    private static int blend(int base, int over, double a) {
        int r = (int) Math.round(((base >> 16) & 0xff) * (1 - a) + ((over >> 16) & 0xff) * a);
        int g = (int) Math.round(((base >> 8) & 0xff) * (1 - a) + ((over >> 8) & 0xff) * a);
        int b = (int) Math.round((base & 0xff) * (1 - a) + (over & 0xff) * a);
        return (r << 16) | (g << 8) | b;
    }

    private static int firstAtLeast(int[] counts, int min) {
        for (int i = 0; i < counts.length; i++) {
            if (counts[i] >= min) {
                return i;
            }
        }
        return -1;
    }

    private static int lastAtLeast(int[] counts, int min) {
        for (int i = counts.length - 1; i >= 0; i--) {
            if (counts[i] >= min) {
                return i;
            }
        }
        return -1;
    }

    /** A box of the analysis copy in the original's pixels. */
    private static Box back(Box box, double scale) {
        return new Box((int) Math.floor(box.x() / scale), (int) Math.floor(box.y() / scale),
            (int) Math.ceil(box.width() / scale), (int) Math.ceil(box.height() / scale));
    }

    static byte[] png(BufferedImage image) {
        try (ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            ImageIO.write(image, "png", out);
            return out.toByteArray();
        } catch (IOException e) {
            throw new TryOnProvider.TryOnFailedException("picture could not be written", e);
        }
    }

    /** JPEG at quality 0.92: a photo-sized PNG would be several times bigger. */
    static byte[] jpeg(BufferedImage image) {
        ImageWriter writer = ImageIO.getImageWritersByFormatName("jpeg").next();
        try (ByteArrayOutputStream out = new ByteArrayOutputStream();
             ImageOutputStream stream = ImageIO.createImageOutputStream(out)) {
            writer.setOutput(stream);
            ImageWriteParam param = writer.getDefaultWriteParam();
            param.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
            param.setCompressionQuality(0.92f);
            writer.write(null, new IIOImage(image, null, null), param);
            stream.flush();
            return out.toByteArray();
        } catch (IOException e) {
            throw new TryOnProvider.TryOnFailedException("picture could not be written", e);
        } finally {
            writer.dispose();
        }
    }
}
