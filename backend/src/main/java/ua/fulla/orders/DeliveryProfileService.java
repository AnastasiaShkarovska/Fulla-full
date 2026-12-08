package ua.fulla.orders;

import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;

/** «Дані для доставки» of a logged-in buyer: read and saved for /account and /checkout. */
@Service
class DeliveryProfileService {

    private final DeliveryProfileRepository repository;

    DeliveryProfileService(DeliveryProfileRepository repository) {
        this.repository = repository;
    }

    Optional<DeliveryProfile> find(UUID buyerId) {
        return repository.find(buyerId);
    }

    DeliveryProfile save(UUID buyerId, DeliveryProfileForm form) {
        return repository.save(buyerId, form.validate());
    }
}
