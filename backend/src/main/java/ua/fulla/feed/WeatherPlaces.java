package ua.fulla.feed;

import java.util.Map;
import java.util.Optional;
import ua.fulla.common.CityDirectory;

/**
 * Where the forecast is taken for the buyer's place (ADR-0031 п. 4): the regional centre of the
 * chosen city or region; «Уся Україна» = Kyiv. The coordinates stay on the server — the buyer
 * gets only the «сезонний профіль».
 */
final class WeatherPlaces {

    record Point(String region, double latitude, double longitude) {}

    /** Region key of cities.json → its centre. */
    private static final Map<String, double[]> CENTRES = Map.ofEntries(
        Map.entry("kyiv-city", new double[] {50.45, 30.52}),
        Map.entry("vinnytska", new double[] {49.23, 28.47}),
        Map.entry("volynska", new double[] {50.75, 25.34}),
        Map.entry("dnipropetrovska", new double[] {48.46, 35.05}),
        Map.entry("donetska", new double[] {48.74, 37.58}),
        Map.entry("zhytomyrska", new double[] {50.25, 28.66}),
        Map.entry("zakarpatska", new double[] {48.62, 22.29}),
        Map.entry("zaporizka", new double[] {47.84, 35.14}),
        Map.entry("ivano-frankivska", new double[] {48.92, 24.71}),
        Map.entry("kyivska", new double[] {50.45, 30.52}),
        Map.entry("kirovohradska", new double[] {48.51, 32.26}),
        Map.entry("luhanska", new double[] {48.57, 39.31}),
        Map.entry("lvivska", new double[] {49.84, 24.03}),
        Map.entry("mykolaivska", new double[] {46.98, 31.99}),
        Map.entry("odeska", new double[] {46.48, 30.72}),
        Map.entry("poltavska", new double[] {49.59, 34.55}),
        Map.entry("rivnenska", new double[] {50.62, 26.25}),
        Map.entry("sumska", new double[] {50.91, 34.80}),
        Map.entry("ternopilska", new double[] {49.55, 25.59}),
        Map.entry("kharkivska", new double[] {49.99, 36.23}),
        Map.entry("khersonska", new double[] {46.64, 32.62}),
        Map.entry("khmelnytska", new double[] {49.42, 26.99}),
        Map.entry("cherkaska", new double[] {49.44, 32.06}),
        Map.entry("chernivetska", new double[] {48.29, 25.94}),
        Map.entry("chernihivska", new double[] {51.50, 31.29}));

    private static final String DEFAULT_REGION = "kyiv-city";

    private WeatherPlaces() {}

    /**
     * The point of a place as the frontend stores it («all», «region:lvivska», «city:lviv»);
     * anything unknown is all of Ukraine.
     */
    static Point of(String place) {
        String region = regionOf(place).filter(CENTRES::containsKey).orElse(DEFAULT_REGION);
        double[] centre = CENTRES.get(region);
        return new Point(region, centre[0], centre[1]);
    }

    private static Optional<String> regionOf(String place) {
        if (place == null) {
            return Optional.empty();
        }
        if (place.startsWith("region:")) {
            return Optional.of(place.substring("region:".length()));
        }
        if (place.startsWith("city:")) {
            return CityDirectory.regionOf(place.substring("city:".length()));
        }
        return Optional.empty();
    }
}
