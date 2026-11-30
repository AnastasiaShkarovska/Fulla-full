package ua.fulla.common;

import jakarta.servlet.http.HttpSession;
import jakarta.servlet.http.HttpSessionEvent;
import jakarta.servlet.http.HttpSessionListener;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.stereotype.Component;

/**
 * The open sessions of each account, so a password change can end the others (api.md §2.3,
 * {@code POST /api/me/password}). Sessions stay the default in-memory {@code HttpSession}
 * (ADR-0006): this is only an index over them, filled by {@link SessionLogin} and emptied by
 * logout, by the end of a session (this listener) and by {@link #endOthers}. Nothing is stored
 * in the database.
 */
@Component
public class AccountSessions implements HttpSessionListener {

    private record Key(SessionAccount.AccountType type, UUID accountId) {}

    private final Map<Key, Set<HttpSession>> sessions = new ConcurrentHashMap<>();
    private final Map<String, Key> keyBySessionId = new ConcurrentHashMap<>();

    void add(SessionAccount account, HttpSession session) {
        Key key = new Key(account.accountType(), account.accountId());
        sessions.computeIfAbsent(key, k -> ConcurrentHashMap.newKeySet()).add(session);
        keyBySessionId.put(session.getId(), key);
    }

    void remove(HttpSession session) {
        Key key = keyBySessionId.remove(session.getId());
        if (key == null) {
            return;
        }
        sessions.computeIfPresent(key, (k, set) -> {
            set.remove(session);
            return set.isEmpty() ? null : set;
        });
    }

    /**
     * Ends every session of the account except {@code keep} (the one that asked). A session that
     * has already ended on its own is just forgotten. Returns how many were ended.
     */
    public int endOthers(SessionAccount.AccountType type, UUID accountId, HttpSession keep) {
        Set<HttpSession> open = sessions.getOrDefault(new Key(type, accountId), Set.of());
        int ended = 0;
        for (HttpSession session : Set.copyOf(open)) {
            if (keep != null && session.getId().equals(keep.getId())) {
                continue;
            }
            remove(session);
            try {
                session.invalidate();
                ended++;
            } catch (IllegalStateException alreadyInvalid) {
                // Expired meanwhile: nothing left to end.
            }
        }
        return ended;
    }

    @Override
    public void sessionDestroyed(HttpSessionEvent event) {
        remove(event.getSession());
    }
}
