package ua.fulla.tryon;

import java.awt.BasicStroke;
import java.awt.Color;
import java.awt.Font;
import java.awt.FontMetrics;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import javax.imageio.ImageIO;

/**
 * The demo try-on (ADR-0030): no model, no network. One PNG with the buyer's photo on the left,
 * the product's photo on the right (with «Доповни образ»: the main product, then the addon) and
 * «Демо-примірка» across the top. A photo Java can't
 * decode (WEBP) or a product photo that is only an external URL (never downloaded, A-15) becomes
 * a plain panel with its caption.
 */
class DemoTryOnProvider implements TryOnProvider {

    static final String LABEL = "Демо-примірка";
    static final int PANEL_HEIGHT = 800;
    static final int BANNER_HEIGHT = 64;
    private static final int PLACEHOLDER_WIDTH = 560;
    private static final Color OLIVE = new Color(0x4b, 0x52, 0x3a);
    private static final Color PANEL = new Color(0xee, 0xec, 0xe4);

    @Override
    public String mode() {
        return "demo";
    }

    @Override
    public Result tryOn(Person person, Garment garment) {
        return tryOnAll(person, List.of(garment));
    }

    /**
     * «Доповни образ» in the demo: the buyer's photo and then each product in turn (the main one,
     * then the addon), side by side under one «Демо-примірка».
     */
    Result tryOnAll(Person person, List<Garment> garments) {
        List<BufferedImage> panels = new ArrayList<>();
        panels.add(panel(decode(person.bytes()), "Ваше фото"));
        for (Garment garment : garments) {
            panels.add(panel(decode(garment.imageBytes()), garment.name()));
        }
        int width = panels.stream().mapToInt(BufferedImage::getWidth).sum();
        BufferedImage canvas = new BufferedImage(width, BANNER_HEIGHT + PANEL_HEIGHT, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = canvas.createGraphics();
        try {
            g.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING, RenderingHints.VALUE_TEXT_ANTIALIAS_ON);
            g.setColor(OLIVE);
            g.fillRect(0, 0, width, BANNER_HEIGHT);
            g.setColor(Color.WHITE);
            g.setFont(new Font(Font.SANS_SERIF, Font.BOLD, 30));
            drawCentred(g, LABEL, 0, width, BANNER_HEIGHT / 2);
            int x = 0;
            g.setStroke(new BasicStroke(4));
            for (BufferedImage panel : panels) {
                g.drawImage(panel, x, BANNER_HEIGHT, null);
                if (x > 0) {
                    g.setColor(Color.WHITE);
                    g.drawLine(x, BANNER_HEIGHT, x, BANNER_HEIGHT + PANEL_HEIGHT);
                }
                x += panel.getWidth();
            }
        } finally {
            g.dispose();
        }
        return new Result("image/png", png(canvas));
    }

    /** The picture scaled to PANEL_HEIGHT, or a plain panel with the caption when there is none. */
    private static BufferedImage panel(BufferedImage source, String caption) {
        if (source != null && source.getHeight() > 0) {
            int width = Math.max(1, Math.round(source.getWidth() * (PANEL_HEIGHT / (float) source.getHeight())));
            BufferedImage scaled = new BufferedImage(width, PANEL_HEIGHT, BufferedImage.TYPE_INT_RGB);
            Graphics2D g = scaled.createGraphics();
            try {
                g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
                g.setColor(Color.WHITE);
                g.fillRect(0, 0, width, PANEL_HEIGHT);
                g.drawImage(source, 0, 0, width, PANEL_HEIGHT, null);
            } finally {
                g.dispose();
            }
            return scaled;
        }
        BufferedImage plain = new BufferedImage(PLACEHOLDER_WIDTH, PANEL_HEIGHT, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = plain.createGraphics();
        try {
            g.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING, RenderingHints.VALUE_TEXT_ANTIALIAS_ON);
            g.setColor(PANEL);
            g.fillRect(0, 0, PLACEHOLDER_WIDTH, PANEL_HEIGHT);
            g.setColor(OLIVE);
            g.setFont(new Font(Font.SANS_SERIF, Font.PLAIN, 26));
            String text = caption == null || caption.isBlank() ? "Фото товару" : caption;
            drawCentred(g, text.length() > 40 ? text.substring(0, 39) + "…" : text, 0, PLACEHOLDER_WIDTH,
                PANEL_HEIGHT / 2);
        } finally {
            g.dispose();
        }
        return plain;
    }

    /** null for no bytes and for a format ImageIO can't read (WEBP without a plugin). */
    private static BufferedImage decode(byte[] bytes) {
        if (bytes == null || bytes.length == 0) {
            return null;
        }
        try {
            return ImageIO.read(new ByteArrayInputStream(bytes));
        } catch (IOException | RuntimeException e) {
            return null;
        }
    }

    private static void drawCentred(Graphics2D g, String text, int left, int width, int middleY) {
        FontMetrics metrics = g.getFontMetrics();
        int x = left + (width - metrics.stringWidth(text)) / 2;
        int y = middleY + (metrics.getAscent() - metrics.getDescent()) / 2;
        g.drawString(text, Math.max(left, x), y);
    }

    private static byte[] png(BufferedImage image) {
        try (ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            ImageIO.write(image, "png", out);
            return out.toByteArray();
        } catch (IOException e) {
            throw new TryOnFailedException("demo picture could not be written", e);
        }
    }
}
