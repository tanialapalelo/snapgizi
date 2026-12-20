-- One weight per user and local day; logging again the same day overwrites it.
-- kg is numeric with one decimal, never float.
CREATE TABLE weights (
    user_id    bigint       NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    local_date date         NOT NULL,
    kg         numeric(4, 1) NOT NULL CHECK (kg > 0),
    PRIMARY KEY (user_id, local_date)
);
