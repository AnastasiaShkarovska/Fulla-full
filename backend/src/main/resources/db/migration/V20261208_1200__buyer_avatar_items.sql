-- «Гардероб їжачка» (ADR-0023): the IDs of the items the registered buyer's hedgehog wears,
-- e.g. {beanie-hat,scarf}. The catalogue of items is static code (AvatarCatalog.java and
-- frontend/src/shared/avatar/wardrobe.ts), not a table; the service checks the IDs and the slot
-- rules before every write. Empty = the plain hedgehog.
ALTER TABLE buyer_accounts
    ADD COLUMN avatar_items text[] NOT NULL DEFAULT '{}';
