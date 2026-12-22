-- Where a meal came from, picked by the user before a scan or on a manual
-- meal. Optional: null means unknown, and every meal saved before this reads
-- as null. The scan note is never stored.
ALTER TABLE meals
    ADD COLUMN origin text CHECK (origin IN ('home_cooked', 'restaurant', 'packaged'));
