package ua.fulla.delivery;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import ua.fulla.common.ApiException;
import ua.fulla.common.ErrorCode;

/**
 * City and branch search of Nova Poshta (ADR-0029): the public JSON API
 * ({@code Address.getCities}, {@code AddressGeneral.getWarehouses}) with the key from the env,
 * or the built-in list when there is no key. Only the delivery address goes out; never anything
 * about the buyer.
 */
@Service
public class DeliveryService {

    private static final Logger log = LoggerFactory.getLogger(DeliveryService.class);

    public enum WarehouseType { WAREHOUSE, POSTOMAT }

    public record City(String ref, String name, String area) {}

    public record Warehouse(String ref, String name, String number, WarehouseType type) {}

    public record Found<T>(List<T> items, boolean mock) {}

    private final NovaPoshtaProperties properties;
    private final HttpClient http;
    private final JsonMapper json = JsonMapper.builder().build();

    DeliveryService(NovaPoshtaProperties properties) {
        this.properties = properties;
        this.http = HttpClient.newBuilder().connectTimeout(properties.timeout()).build();
    }

    public Found<City> cities(String query) {
        String q = query == null ? "" : query.strip();
        if (q.length() < 2) {
            return new Found<>(List.of(), properties.useMock());
        }
        if (properties.useMock()) {
            return new Found<>(MockNovaPoshta.cities(q), true);
        }
        JsonNode data = call("Address", "getCities", Map.of("FindByString", q, "Limit", "20", "Page", "1"));
        List<City> cities = new ArrayList<>();
        for (JsonNode city : data) {
            cities.add(new City(city.path("Ref").asString(), city.path("Description").asString(),
                city.path("AreaDescription").asString()));
        }
        return new Found<>(cities, false);
    }

    public Found<Warehouse> warehouses(String cityRef, WarehouseType type, String query) {
        if (cityRef == null || !cityRef.matches("[A-Za-z0-9-]{1,64}")) {
            return new Found<>(List.of(), properties.useMock());
        }
        String q = query == null ? "" : query.strip();
        if (properties.useMock()) {
            return new Found<>(MockNovaPoshta.warehouses(cityRef, type, q), true);
        }
        JsonNode data = call("AddressGeneral", "getWarehouses",
            Map.of("CityRef", cityRef, "FindByString", q, "Limit", "50", "Page", "1"));
        List<Warehouse> result = new ArrayList<>();
        for (JsonNode w : data) {
            boolean postomat = "Postomat".equalsIgnoreCase(w.path("CategoryOfWarehouse").asString());
            WarehouseType wType = postomat ? WarehouseType.POSTOMAT : WarehouseType.WAREHOUSE;
            if (wType == type) {
                result.add(new Warehouse(w.path("Ref").asString(), w.path("Description").asString(),
                    w.path("Number").asString(), wType));
            }
        }
        return new Found<>(result, false);
    }

    /** Nova Poshta tracking page of a waybill (ТТН). */
    public static String trackingUrl(String ttn) {
        return ttn == null ? null : "https://novaposhta.ua/tracking/?cargo_number=" + ttn;
    }

    private JsonNode call(String model, String method, Map<String, String> props) {
        try {
            String body = json.writeValueAsString(Map.of(
                "apiKey", properties.apiKey(), "modelName", model, "calledMethod", method, "methodProperties", props));
            HttpRequest request = HttpRequest.newBuilder(URI.create(properties.apiUrl()))
                .timeout(properties.timeout())
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(body))
                .build();
            HttpResponse<String> response = http.send(request, HttpResponse.BodyHandlers.ofString());
            JsonNode root = json.readTree(response.body());
            if (response.statusCode() != 200 || !root.path("success").asBoolean(false)) {
                log.warn("Nova Poshta {}.{} answered {}: {}", model, method, response.statusCode(),
                    root.path("errors").toString().toLowerCase(Locale.ROOT));
                throw unavailable();
            }
            return root.path("data");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw unavailable();
        } catch (ApiException e) {
            throw e;
        } catch (Exception e) {
            log.warn("Nova Poshta {}.{} failed: {}", model, method, e.toString());
            throw unavailable();
        }
    }

    private static ApiException unavailable() {
        return new ApiException(HttpStatus.SERVICE_UNAVAILABLE, ErrorCode.SERVICE_UNAVAILABLE,
            "Nova Poshta search is unavailable");
    }
}
