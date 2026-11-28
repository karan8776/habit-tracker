-- Phase 0: initial migration.
-- citext = case-insensitive text. Used for users.email from Phase 1 (docs/03-data-model.md §4).
CREATE EXTENSION IF NOT EXISTS citext;
