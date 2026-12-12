package ua.fulla.common;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import tools.jackson.databind.json.JsonMapper;

/**
 * The fixed city directory (data-model.md §2.7): {@code cities.json} on the classpath, copied
 * by Maven from frontend/src/shared/cities.json, so the frontend and the backend read one file.
 * Only the keys and their order matter here; names are shown by the frontend.
 */
public final class CityDirectory {

    record City(String key, String name, String regionKey, String in) {}

    record Region(String key, String name, String shortName, String in) {}

    record File(List<Region> regions, List<City> cities) {}

    /** City key → its position in the directory (regions in order, cities inside each). */
    private static final Map<String, Integer> ORDER = load();
    /** City key → its region key. */
    private static final Map<String, String> REGIONS = loadRegions();

    private CityDirectory() {}

    private static Map<String, Integer> load() {
        try (InputStream in = CityDirectory.class.getResourceAsStream("/cities.json")) {
            if (in == null) {
                throw new IllegalStateException("cities.json is not on the classpath (see pom.xml resources)");
            }
            File file = JsonMapper.builder().build().readValue(in, File.class);
            Map<String, Integer> order = new LinkedHashMap<>();
            for (Region region : file.regions()) {
                for (City city : file.cities()) {
                    if (city.regionKey().equals(region.key())) {
                        order.put(city.key(), order.size());
                    }
                }
            }
            return Map.copyOf(order);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private static Map<String, String> loadRegions() {
        try (InputStream in = CityDirectory.class.getResourceAsStream("/cities.json")) {
            if (in == null) {
                throw new IllegalStateException("cities.json is not on the classpath (see pom.xml resources)");
            }
            File file = JsonMapper.builder().build().readValue(in, File.class);
            Map<String, String> regions = new LinkedHashMap<>();
            for (City city : file.cities()) {
                regions.put(city.key(), city.regionKey());
            }
            return Map.copyOf(regions);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /** The region of a city of the directory; empty for an unknown key. */
    public static java.util.Optional<String> regionOf(String cityKey) {
        return java.util.Optional.ofNullable(cityKey == null ? null : REGIONS.get(cityKey));
    }

    public static boolean isCity(String key) {
        return key != null && ORDER.containsKey(key);
    }

    /** The keys in directory order (regions as listed, cities inside each), without repeats. */
    public static List<String> sorted(java.util.Collection<String> keys) {
        return keys.stream().distinct().filter(ORDER::containsKey)
            .sorted(java.util.Comparator.comparing(ORDER::get)).toList();
    }

    public static int size() {
        return ORDER.size();
    }
}
