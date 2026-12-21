package ua.fulla.buyer;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ua.fulla.common.Measurements;

/**
 * «Мої мірки»: the measurements a buyer last entered for «Під мої мірки», kept to fill the
 * fields next time. Saved when the buyer ticks «Зберегти мірки в профілі» (or on /account),
 * changed and removed only by the buyer.
 */
@Service
class BuyerMeasurementsService {

    /** {@code measurements} empty and {@code updatedAt} null: nothing saved. */
    record Saved(Map<String, BigDecimal> measurements, Instant updatedAt) {}

    private final BuyerMeasurementsRepository repository;

    BuyerMeasurementsService(BuyerMeasurementsRepository repository) {
        this.repository = repository;
    }

    @Transactional(readOnly = true)
    Saved get(UUID buyerId) {
        return repository.find(buyerId)
            .map(row -> new Saved(Measurements.fromJson(row.measurementsJson()), row.updatedAt()))
            .orElse(new Saved(Map.of(), null));
    }

    /** Any measurements of the list, each in its range (none is required here); at least one. */
    @Transactional
    Saved save(UUID buyerId, Map<String, BigDecimal> measurements) {
        Map<String, BigDecimal> values = Measurements.validate(measurements, List.of(), null);
        if (values.isEmpty()) {
            Measurements.validate(Map.of(), List.of(Measurements.Measurement.HEIGHT.key()), null);
        }
        repository.save(buyerId, Measurements.toJson(values));
        return get(buyerId);
    }

    @Transactional
    void delete(UUID buyerId) {
        repository.delete(buyerId);
    }
}
