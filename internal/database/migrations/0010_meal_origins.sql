-- A meal can come from several places (a mixed plate), so origin (one value)
-- becomes origins (a list of the same three values; empty means unknown).
-- Meals that already have an origin keep it as a one-item list.
ALTER TABLE meals
    ADD COLUMN origins text[] NOT NULL DEFAULT '{}'
    CHECK (origins <@ ARRAY['home_cooked', 'restaurant', 'packaged']);

UPDATE meals SET origins = ARRAY[origin] WHERE origin IS NOT NULL;

ALTER TABLE meals DROP COLUMN origin;
