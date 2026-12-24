package ua.fulla.advertising;

import java.util.List;
import org.springframework.stereotype.Service;
import ua.fulla.advertising.AdvertiseViews.AdvertiseRequestBody;
import ua.fulla.advertising.AdvertiseViews.AdvertiseRequestView;
import ua.fulla.common.LoginId;
import ua.fulla.common.UnicodeText;

/** Saves the requests of /advertise and lists them for the administrator. */
@Service
class AdvertiseService {

    /** The administrator sees the newest ones; older requests stay in the table. */
    static final int LIST_LIMIT = 200;

    private final AdvertiseRepository repository;

    AdvertiseService(AdvertiseRepository repository) {
        this.repository = repository;
    }

    /** {@code body} has passed Bean Validation. */
    void save(AdvertiseRequestBody body) {
        LoginId phone = LoginId.parse(body.phone());
        repository.insert(
            UnicodeText.trim(body.brandName()),
            UnicodeText.trim(body.contactName()),
            body.email(),
            phone == null ? null : phone.value(),
            body.formats().stream().distinct().sorted().toList(),
            UnicodeText.trim(body.message()));
    }

    List<AdvertiseRequestView> newest() {
        return repository.newest(LIST_LIMIT);
    }
}
