package ua.fulla.tryon;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import ua.fulla.images.ImageService;

/**
 * FOR TESTING ONLY (ADR-0030): the virtual try-on of free public Hugging Face Spaces, through
 * their Gradio queue API (protocol {@code sse_v3}; Gradio 4 at the root, Gradio 5/6 under
 * {@code /gradio_api}). The Spaces are chosen by the product's {@link GarmentType}, in order:
 * <ul>
 *   <li>UPPER: {@code yisol/IDM-VTON}, then {@code Kwai-Kolors/Kolors-Virtual-Try-On};</li>
 *   <li>LOWER and FULL: {@code franciszzj/Leffa} (model {@code dress_code}, garment type
 *       {@code lower_body} / {@code dresses}), then {@code levihsu/OOTDiffusion}
 *       ({@code /process_dc}, category {@code Lower-body} / {@code Dress}).</li>
 * </ul>
 * IDM-VTON only replaces the top (a dress becomes a top over an invented skirt), and Kolors has no
 * garment type parameter, so neither gets LOWER or FULL. A product without a type is refused
 * before this provider is called ({@link #supports}).
 *
 * <p>One try-on = upload both photos ({@code POST /upload}), join the queue
 * ({@code POST /queue/join}), read the event stream ({@code GET /queue/data}) until
 * {@code process_completed}, then download the result file from the same Space. Every request
 * carries {@code Authorization: Bearer <HF_TOKEN>} (the free GPU quota of the token's account);
 * the token is never logged or put into an error message.
 *
 * <p>A product photo that is only an external URL is <b>not downloaded</b> by FULLA (A-15): the
 * URL is handed to the Space, which fetches it itself.
 *
 * <p>The endpoints and parameters were taken from each Space's «Use via API» ({@code /info},
 * {@code /config}) on 2026-12-10; a Space may change them at any time — then this provider fails
 * and TryOnService shows the demo with the «busy» note.
 */
class HuggingFaceTryOnProvider implements TryOnProvider {

    /** The Spaces, each with the garment types it handles and how it wants its inputs. */
    enum Space {
        /**
         * Gradio 4, {@code /tryon}: human (image editor), garment, description ({@code garment_des},
         * the prompt «model is wearing …»), auto-mask ({@code is_checked}), auto-crop
         * ({@code is_checked_crop}), denoising steps (20–40), seed.
         */
        IDM_VTON("https://yisol-idm-vton.hf.space", "", 2, EnumSet.of(GarmentType.UPPER)) {
            @Override
            List<Object> data(Map<String, Object> person, Map<String, Object> garment, Inputs in) {
                Map<String, Object> editor = new HashMap<>();
                editor.put("background", person);
                editor.put("layers", List.of());
                editor.put("composite", null);
                // Auto-mask on; the Space's own crop only when we could not cut 3:4 around the
                // person ourselves (its crop is a blind centre crop that cuts heads and feet).
                return List.of(editor, garment, in.description(), true, !in.personIsThreeByFour(), IDM_STEPS, SEED);
            }
        },
        /** Gradio 4, no API name (hidden), fn_index 2: person, garment, seed, random seed. No garment type. */
        KOLORS("https://kwai-kolors-kolors-virtual-try-on.hf.space", "", 2, EnumSet.of(GarmentType.UPPER)) {
            @Override
            List<Object> data(Map<String, Object> person, Map<String, Object> garment, Inputs in) {
                return List.of(person, garment, 0, true);
            }
        },
        /**
         * Gradio 5, {@code /leffa_predict_vt}: person, garment, accelerate, steps, scale, seed, model
         * type, garment type (upper_body | lower_body | dresses), repaint. The {@code dress_code}
         * model is the one trained on lower-body clothes and dresses.
         */
        LEFFA("https://franciszzj-leffa.hf.space", "/gradio_api", 2, EnumSet.of(GarmentType.LOWER, GarmentType.FULL)) {
            @Override
            List<Object> data(Map<String, Object> person, Map<String, Object> garment, Inputs in) {
                String garmentType = in.type() == GarmentType.FULL ? "dresses" : "lower_body";
                // The two radios (accelerate, repaint) take JSON booleans, not the strings "False".
                return List.of(person, garment, false, 30, 2.5, SEED, "dress_code", garmentType, false);
            }
        },
        /**
         * Gradio 6, {@code /process_dc}: model, garment, category (Upper-body | Lower-body | Dress),
         * images, steps, guidance scale, seed. The result is a gallery.
         */
        OOTDIFFUSION("https://levihsu-ootdiffusion.hf.space", "/gradio_api", 8,
                EnumSet.of(GarmentType.LOWER, GarmentType.FULL)) {
            @Override
            List<Object> data(Map<String, Object> person, Map<String, Object> garment, Inputs in) {
                String category = in.type() == GarmentType.FULL ? "Dress" : "Lower-body";
                return List.of(person, garment, category, 1, 20, 2, -1);
            }
        };

        final String root;
        /** "" for Gradio 4, "/gradio_api" for Gradio 5 and 6. */
        final String api;
        final int fnIndex;
        final Set<GarmentType> types;

        Space(String root, String api, int fnIndex, Set<GarmentType> types) {
            this.root = root;
            this.api = api;
            this.fnIndex = fnIndex;
            this.types = types;
        }

        abstract List<Object> data(Map<String, Object> person, Map<String, Object> garment, Inputs in);
    }

    /**
     * What every Space gets: the product's type and its English description (the prompt), and
     * whether the buyer's photo is already our 3:4 cut around the person.
     */
    record Inputs(GarmentType type, String description, boolean personIsThreeByFour) {}

    /** IDM-VTON's best quality (its maximum); its default is 30. */
    static final int IDM_STEPS = 40;
    /** A fixed seed: the same photo and product give the same picture. */
    static final int SEED = 42;

    /**
     * The settings of the pictures this provider makes; part of the cache key, so pictures made
     * with older settings are made again (TryOnCache).
     */
    static final String VERSION = "hf-2026-12-10-cut34-head-steps40";

    /** The second Space is tried only with at least this much of the timeout left. */
    static final Duration MIN_TIME_FOR_NEXT_SPACE = Duration.ofSeconds(20);

    private static final SecureRandom RANDOM = new SecureRandom();

    private final String token;
    private final Duration timeout;
    private final HttpClient http;
    private final List<Space> spaces;
    private final JsonMapper json = JsonMapper.builder().build();

    HuggingFaceTryOnProvider(TryOnProperties properties) {
        this(properties, HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(15))
            .followRedirects(HttpClient.Redirect.NORMAL)
            .build(), List.of(Space.values()));
    }

    HuggingFaceTryOnProvider(TryOnProperties properties, HttpClient http, List<Space> spaces) {
        this.token = properties.hfToken();
        this.timeout = properties.timeout();
        this.http = http;
        this.spaces = List.copyOf(spaces);
    }

    @Override
    public String mode() {
        return "external";
    }

    @Override
    public String version() {
        return VERSION;
    }

    /** A type at least one of the Spaces handles. */
    @Override
    public boolean supports(GarmentType type) {
        return type != null && spaces.stream().anyMatch(space -> space.types.contains(type));
    }

    /** The Spaces for this type, in the order they are tried. */
    List<Space> spacesFor(GarmentType type) {
        return spaces.stream().filter(space -> type != null && space.types.contains(type)).toList();
    }

    @Override
    public Result tryOn(Person person, Garment garment) {
        List<Space> candidates = spacesFor(garment.type());
        if (candidates.isEmpty()) {
            throw new TryOnFailedException("no Space handles garment type " + garment.type());
        }
        if (garment.imageBytes() == null && (garment.imageUrl() == null || !garment.imageUrl().startsWith("https://"))) {
            throw new TryOnFailedException("the product has no photo to try on");
        }
        Instant deadline = Instant.now().plus(timeout);
        // Once for every Space: the 3:4 cut around the person, the product without its white margins.
        TryOnImages.PreparedPerson prepared = TryOnImages.preparePerson(person.bytes());
        Person sent = prepared == null ? person : new Person("image/png", prepared.modelInput());
        Garment garmentSent = garment.imageBytes() == null ? garment
            : new Garment(garment.name(), TryOnImages.prepareGarment(garment.imageBytes()), garment.imageUrl(),
                garment.type(), garment.description());
        Inputs inputs = new Inputs(garment.type(), garment.description() == null ? "" : garment.description(),
            prepared != null);
        List<String> failures = new ArrayList<>();
        for (int i = 0; i < candidates.size(); i++) {
            Space space = candidates.get(i);
            if (i > 0 && remaining(deadline).compareTo(MIN_TIME_FOR_NEXT_SPACE) < 0) {
                break;
            }
            try {
                Result result = run(space, sent, garmentSent, inputs, deadline);
                // Back into the original photo, with the original head.
                return prepared == null ? result : TryOnImages.composeBack(prepared, result);
            } catch (TryOnFailedException e) {
                failures.add(space.name() + ": " + e.getMessage());
            }
        }
        throw new TryOnFailedException("Hugging Face try-on failed (" + String.join("; ", failures) + ")");
    }

    private Result run(Space space, Person person, Garment garment, Inputs inputs, Instant deadline) {
        String session = sessionHash();
        Map<String, Object> personFile = upload(space, person.bytes(), person.contentType(), "person", deadline);
        Map<String, Object> garmentFile = garment.imageBytes() != null
            ? upload(space, garment.imageBytes(), ImageService.contentTypeOf(garment.imageBytes()).orElse("image/jpeg"),
                "garment", deadline)
            : urlFile(garment.imageUrl());

        Map<String, Object> join = new LinkedHashMap<>();
        join.put("data", space.data(personFile, garmentFile, inputs));
        join.put("fn_index", space.fnIndex);
        join.put("session_hash", session);
        join.put("event_data", null);
        join.put("trigger_id", null);
        HttpResponse<byte[]> joined = send(request(space.root + space.api + "/queue/join", deadline)
            .header("Content-Type", "application/json")
            .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(join)))
            .build(), HttpResponse.BodyHandlers.ofByteArray());
        requireOk(joined.statusCode(), "queue/join");
        String eventId = json.readTree(joined.body()).path("event_id").asString("");

        JsonNode output = awaitResult(space, session, eventId, deadline);
        JsonNode file = output.path("data").path(0);
        // A gallery (OOTDiffusion) answers a list of {image, caption}: the first picture.
        if (file.isArray()) {
            file = file.path(0);
        }
        if (file.has("image")) {
            file = file.path("image");
        }
        if (!file.isObject()) {
            String info = output.path("data").path(2).asString("");
            throw new TryOnFailedException("no picture in the answer" + (info.isBlank() ? "" : " (" + info + ")"));
        }
        return download(space, file, deadline);
    }

    /** POST /upload (multipart «files») → the Space's temporary path, as a Gradio FileData. */
    private Map<String, Object> upload(Space space, byte[] bytes, String contentType, String name, Instant deadline) {
        String extension = switch (contentType) {
            case "image/png" -> ".png";
            case "image/webp" -> ".webp";
            default -> ".jpg";
        };
        String filename = name + extension;
        String boundary = "----fulla" + sessionHash();
        ByteArrayOutputStream body = new ByteArrayOutputStream();
        body.writeBytes(("--" + boundary + "\r\nContent-Disposition: form-data; name=\"files\"; filename=\"" + filename
            + "\"\r\nContent-Type: " + contentType + "\r\n\r\n").getBytes(StandardCharsets.UTF_8));
        body.writeBytes(bytes);
        body.writeBytes(("\r\n--" + boundary + "--\r\n").getBytes(StandardCharsets.UTF_8));
        HttpResponse<byte[]> response = send(request(space.root + space.api + "/upload", deadline)
            .header("Content-Type", "multipart/form-data; boundary=" + boundary)
            .POST(HttpRequest.BodyPublishers.ofByteArray(body.toByteArray()))
            .build(), HttpResponse.BodyHandlers.ofByteArray());
        requireOk(response.statusCode(), "upload");
        JsonNode paths = json.readTree(response.body());
        String path = paths.path(0).asString("");
        if (path.isBlank()) {
            throw new TryOnFailedException("upload answered without a path");
        }
        Map<String, Object> file = fileData(path, filename);
        file.put("mime_type", contentType);
        file.put("size", bytes.length);
        return file;
    }

    /** The product's external https photo: the Space downloads it, FULLA does not (A-15). */
    private static Map<String, Object> urlFile(String url) {
        Map<String, Object> file = fileData(url, "garment.jpg");
        file.put("url", url);
        return file;
    }

    private static Map<String, Object> fileData(String path, String name) {
        Map<String, Object> file = new LinkedHashMap<>();
        file.put("path", path);
        file.put("orig_name", name);
        file.put("meta", Map.of("_type", "gradio.FileData"));
        return file;
    }

    /**
     * Reads GET /queue/data until our event completes. The stream is closed at the deadline even if
     * the Space sends nothing more (a watchdog thread), so a stuck queue never holds a request.
     */
    private JsonNode awaitResult(Space space, String session, String eventId, Instant deadline) {
        String url = space.root + space.api + "/queue/data?session_hash="
            + URLEncoder.encode(session, StandardCharsets.UTF_8);
        HttpResponse<InputStream> response = send(request(url, deadline)
            .header("Accept", "text/event-stream")
            .GET()
            .build(), HttpResponse.BodyHandlers.ofInputStream());
        try (InputStream stream = response.body()) {
            requireOk(response.statusCode(), "queue/data");
            Thread watchdog = Thread.ofVirtual().start(() -> {
                try {
                    Thread.sleep(remaining(deadline));
                    stream.close();
                } catch (InterruptedException | IOException ignored) {
                    // done in time, or already closed
                }
            });
            try {
                return readEvents(new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8)), eventId,
                    deadline);
            } finally {
                watchdog.interrupt();
            }
        } catch (IOException e) {
            if (remaining(deadline).isZero()) {
                throw new TryOnFailedException("timed out in the Space's queue", e);
            }
            throw new TryOnFailedException("the Space's event stream broke", e);
        }
    }

    private JsonNode readEvents(BufferedReader reader, String eventId, Instant deadline) throws IOException {
        String line;
        while ((line = reader.readLine()) != null) {
            if (remaining(deadline).isZero()) {
                throw new TryOnFailedException("timed out in the Space's queue");
            }
            if (!line.startsWith("data:")) {
                continue;
            }
            JsonNode event = json.readTree(line.substring(5).strip());
            String id = event.path("event_id").asString("");
            if (!eventId.isEmpty() && !id.isEmpty() && !id.equals(eventId)) {
                continue;
            }
            switch (event.path("msg").asString("")) {
                case "queue_full" -> throw new TryOnFailedException("the Space's queue is full");
                case "unexpected_error" -> throw new TryOnFailedException("the Space failed: "
                    + shorten(event.path("message").asString("")));
                case "process_completed" -> {
                    JsonNode output = event.path("output");
                    if (!event.path("success").asBoolean(false) || output.hasNonNull("error")) {
                        throw new TryOnFailedException("the Space failed: " + shorten(output.path("error").asString("")));
                    }
                    return output;
                }
                case "close_stream" -> throw new TryOnFailedException("the Space closed the stream without a result");
                default -> { } // estimation, process_starts, progress, heartbeat
            }
        }
        throw new TryOnFailedException("the Space's event stream ended without a result");
    }

    /** Downloads the result file — only from the same Space, never from another address. */
    private Result download(Space space, JsonNode file, Instant deadline) {
        String url = file.path("url").asString("");
        if (url.isBlank()) {
            url = space.root + space.api + "/file=" + file.path("path").asString("");
        }
        if (!url.startsWith(space.root + "/")) {
            throw new TryOnFailedException("the result is not on the Space's own address");
        }
        HttpResponse<byte[]> response = send(request(url, deadline).GET().build(),
            HttpResponse.BodyHandlers.ofByteArray());
        requireOk(response.statusCode(), "result download");
        byte[] bytes = response.body() == null ? new byte[0] : response.body();
        String contentType = ImageService.contentTypeOf(bytes)
            .orElseThrow(() -> new TryOnFailedException("the Space did not answer with an image"));
        return new Result(contentType, bytes);
    }

    private HttpRequest.Builder request(String url, Instant deadline) {
        Duration left = remaining(deadline);
        if (left.isZero()) {
            throw new TryOnFailedException("timed out");
        }
        return HttpRequest.newBuilder(URI.create(url))
            .timeout(left)
            .header("Authorization", "Bearer " + token);
    }

    private <T> HttpResponse<T> send(HttpRequest request, HttpResponse.BodyHandler<T> handler) {
        try {
            return http.send(request, handler);
        } catch (IOException e) {
            // Only the path: the token is in a header, never in a message.
            throw new TryOnFailedException("Space unreachable (" + request.uri().getPath() + ")", e);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new TryOnFailedException("try-on interrupted", e);
        }
    }

    private static void requireOk(int status, String step) {
        if (status / 100 != 2) {
            throw new TryOnFailedException(step + " answered " + status);
        }
    }

    private static Duration remaining(Instant deadline) {
        Duration left = Duration.between(Instant.now(), deadline);
        return left.isNegative() ? Duration.ZERO : left;
    }

    private static String sessionHash() {
        String alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
        StringBuilder hash = new StringBuilder();
        for (int i = 0; i < 11; i++) {
            hash.append(alphabet.charAt(RANDOM.nextInt(alphabet.length())));
        }
        return hash.toString();
    }

    private static String shorten(String text) {
        return text.length() > 200 ? text.substring(0, 200) + "…" : text;
    }
}
