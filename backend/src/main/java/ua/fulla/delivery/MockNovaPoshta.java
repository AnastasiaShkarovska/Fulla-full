package ua.fulla.delivery;

import java.util.List;
import java.util.Locale;
import ua.fulla.delivery.DeliveryService.City;
import ua.fulla.delivery.DeliveryService.Warehouse;
import ua.fulla.delivery.DeliveryService.WarehouseType;

/**
 * Development data instead of the Nova Poshta API (no {@code NOVA_POSHTA_API_KEY}): a few cities
 * with made-up branches and parcel lockers. The refs start with {@code mock-}, so an order placed
 * with them is easy to recognise.
 */
final class MockNovaPoshta {

    private MockNovaPoshta() {}

    private static final List<City> CITIES = List.of(
        new City("mock-kyiv", "Київ", "Київська"),
        new City("mock-lviv", "Львів", "Львівська"),
        new City("mock-odesa", "Одеса", "Одеська"),
        new City("mock-kharkiv", "Харків", "Харківська"),
        new City("mock-dnipro", "Дніпро", "Дніпропетровська"),
        new City("mock-ivano-frankivsk", "Івано-Франківськ", "Івано-Франківська"));

    static List<City> cities(String query) {
        String q = query.toLowerCase(Locale.ROOT);
        return CITIES.stream().filter(c -> c.name().toLowerCase(Locale.ROOT).startsWith(q)).toList();
    }

    static List<Warehouse> warehouses(String cityRef, WarehouseType type, String query) {
        City city = CITIES.stream().filter(c -> c.ref().equals(cityRef)).findFirst().orElse(null);
        if (city == null) {
            return List.of();
        }
        String street = switch (cityRef) {
            case "mock-kyiv" -> "вул. Хрещатик";
            case "mock-lviv" -> "вул. Городоцька";
            case "mock-odesa" -> "вул. Дерибасівська";
            default -> "вул. Центральна";
        };
        List<Warehouse> all = type == WarehouseType.POSTOMAT
            ? List.of(
                new Warehouse(cityRef + "-p1", "Поштомат №5101: " + street + ", 3 (АТБ)", "5101", type),
                new Warehouse(cityRef + "-p2", "Поштомат №5102: " + street + ", 20 (Сільпо)", "5102", type))
            : List.of(
                new Warehouse(cityRef + "-w1", "Відділення №1: " + street + ", 1", "1", type),
                new Warehouse(cityRef + "-w2", "Відділення №2 (до 30 кг): " + street + ", 15", "2", type),
                new Warehouse(cityRef + "-w3", "Відділення №3: просп. Свободи, 7", "3", type));
        String q = query.toLowerCase(Locale.ROOT);
        return all.stream().filter(w -> q.isEmpty() || w.name().toLowerCase(Locale.ROOT).contains(q)).toList();
    }
}
