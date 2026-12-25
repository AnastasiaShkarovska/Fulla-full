package ua.fulla.advertising;

import java.util.Arrays;
import java.util.List;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import ua.fulla.advertising.AdvertiseViews.AdvertiseRequestView;
import ua.fulla.common.Timestamps;

/** {@code advertise_requests}: insert and read only. */
@Repository
class AdvertiseRepository {

    private final JdbcClient jdbc;

    AdvertiseRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    void insert(String brandName, String contactName, String email, String phone, List<AdFormat> formats,
            String message) {
        jdbc.sql("""
                INSERT INTO advertise_requests
                    (brand_name, contact_name, email, phone, formats, message, privacy_consent_at)
                VALUES (:brandName, :contactName, :email, :phone, CAST(:formats AS varchar(20)[]), :message, now())
                """)
            .param("brandName", brandName)
            .param("contactName", contactName)
            .param("email", email)
            .param("phone", phone)
            // An array literal of our own enum values: a Java array would be expanded into «?, ?».
            .param("formats", formats.stream().map(AdFormat::dbValue).collect(Collectors.joining(",", "{", "}")))
            .param("message", message)
            .update();
    }

    /** The newest first. */
    List<AdvertiseRequestView> newest(int limit) {
        return jdbc.sql("""
                SELECT id, brand_name, contact_name, email, phone, formats, message, created_at
                FROM advertise_requests
                ORDER BY created_at DESC, id
                LIMIT :limit
                """)
            .param("limit", limit)
            .query((rs, row) -> new AdvertiseRequestView(
                rs.getObject("id", UUID.class),
                rs.getString("brand_name"),
                rs.getString("contact_name"),
                rs.getString("email"),
                rs.getString("phone"),
                Arrays.stream((String[]) rs.getArray("formats").getArray()).map(AdFormat::fromDb).toList(),
                rs.getString("message"),
                Timestamps.instant(rs, "created_at")))
            .list();
    }
}
