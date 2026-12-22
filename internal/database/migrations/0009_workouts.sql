-- Workouts: a record of exercise with a rough estimate of kcal burned.
-- A workout's id is the client's UUID, so saving it twice is one row.
-- met_tenths is the AI's MET value times 10 (null for a hand-typed entry, whose
-- kcal is typed too). weight_tenths is the body weight (tenths of a kg) the kcal
-- was computed with, kept so a changed duration recalculates from the same weight.
-- had_note records only whether the user wrote words beside a video link; the
-- note itself is never stored.
CREATE TABLE workouts (
    id            uuid        PRIMARY KEY,
    user_id       bigint      NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    done_at       timestamptz NOT NULL,
    name          text        NOT NULL,
    video_id      text,
    minutes       integer     NOT NULL CHECK (minutes BETWEEN 1 AND 600),
    met_tenths    integer     CHECK (met_tenths BETWEEN 10 AND 180),
    had_note      boolean     NOT NULL DEFAULT false,
    weight_tenths integer     CHECK (weight_tenths > 0),
    kcal          integer     NOT NULL CHECK (kcal >= 0),
    created_at    timestamptz NOT NULL DEFAULT now()
);

-- A day asks for one user's workouts in a time range.
CREATE INDEX workouts_user_done_at_idx ON workouts (user_id, done_at);

-- A repeated video looks for this user's earlier entry of it.
CREATE INDEX workouts_user_video_idx ON workouts (user_id, video_id) WHERE video_id IS NOT NULL;

-- One row per user and local day; the 16th estimate of a day is refused.
-- Apart from scan_usage: workout estimates never use up meal scans.
CREATE TABLE workout_usage (
    user_id    bigint  NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    local_date date    NOT NULL,
    count      integer NOT NULL CHECK (count >= 0),
    PRIMARY KEY (user_id, local_date)
);
