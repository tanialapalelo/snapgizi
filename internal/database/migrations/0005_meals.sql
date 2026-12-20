-- Meals and their items. A meal's id is the client's UUID, so saving the same
-- meal twice is one row. Grams are numeric with one decimal, never float.
-- thumbnail comes with the scan ticket; manual meals have none.
CREATE TABLE meals (
    id         uuid        PRIMARY KEY,
    user_id    bigint      NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    eaten_at   timestamptz NOT NULL,
    slot       text        NOT NULL CHECK (slot IN ('breakfast', 'lunch', 'dinner', 'snack')),
    source     text        NOT NULL CHECK (source IN ('scan', 'manual')),
    created_at timestamptz NOT NULL DEFAULT now()
);

-- Today asks for one user's meals in a time range.
CREATE INDEX meals_user_eaten_at_idx ON meals (user_id, eaten_at);

CREATE TABLE meal_items (
    id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    meal_id   uuid          NOT NULL REFERENCES meals (id) ON DELETE CASCADE,
    name      text          NOT NULL,
    portion   text,
    kcal      integer       NOT NULL CHECK (kcal >= 0),
    protein_g numeric(5, 1) NOT NULL CHECK (protein_g >= 0),
    carbs_g   numeric(5, 1) NOT NULL DEFAULT 0 CHECK (carbs_g >= 0),
    fat_g     numeric(5, 1) NOT NULL DEFAULT 0 CHECK (fat_g >= 0),
    uncertain boolean       NOT NULL DEFAULT false
);

CREATE INDEX meal_items_meal_id_idx ON meal_items (meal_id);
