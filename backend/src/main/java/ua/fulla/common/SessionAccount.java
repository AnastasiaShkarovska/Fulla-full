package ua.fulla.common;

import java.io.Serializable;
import java.util.UUID;

/**
 * The principal kept in the HTTP session: a brand, a buyer or a FULLA administrator (ADR-0034),
 * never two of them (ADR-0006).
 * Controllers read the owner ID from here, never from the request (INV-07).
 */
public record SessionAccount(AccountType accountType, UUID accountId, String email) implements Serializable {

    public enum AccountType {
        BRAND,
        BUYER,
        /** FULLA's own staff: decides return disputes (ADR-0034). No registration, created from the terminal. */
        ADMIN
    }
}
