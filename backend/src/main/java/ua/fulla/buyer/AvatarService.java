package ua.fulla.buyer;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import ua.fulla.common.ApiException;
import ua.fulla.common.ErrorCode;

/**
 * What the registered buyer's hedgehog wears (ADR-0023). The set is replaced as a whole, so a
 * retry is harmless; it is checked against AvatarCatalog before it is saved.
 */
@Service
class AvatarService {

    private final BuyerAccountRepository repository;

    AvatarService(BuyerAccountRepository repository) {
        this.repository = repository;
    }

    /** The worn set; IDs removed from the catalogue are left out (ADR-0023), never an error. */
    List<String> items(UUID buyerId) {
        return AvatarCatalog.known(repository.avatarItems(buyerId));
    }

    /** Saves the set and returns it; an unknown ID or two items in one slot → 400. */
    List<String> wear(UUID buyerId, List<String> itemIds) {
        String problem = AvatarCatalog.problem(itemIds);
        if (problem != null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED, problem,
                Map.of("itemIds", ErrorCode.VALIDATION_FAILED));
        }
        repository.updateAvatarItems(buyerId, itemIds);
        return items(buyerId);
    }
}
