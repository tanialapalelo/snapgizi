-- The scan ticket: a meal's thumbnail (a ~200 px JPEG re-encoded from the
-- pixels; the only picture ever kept) and the per-day count of AI scans.
ALTER TABLE meals ADD COLUMN thumbnail bytea;

-- One row per user and local day; the 16th scan of a day is refused.
CREATE TABLE scan_usage (
    user_id    bigint  NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    local_date date    NOT NULL,
    count      integer NOT NULL CHECK (count >= 0),
    PRIMARY KEY (user_id, local_date)
);
