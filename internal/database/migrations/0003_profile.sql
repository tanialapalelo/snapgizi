-- Onboarding answers and the calorie and protein targets. All NULL until the
-- user finishes onboarding; target_protein_g is whole grams.
ALTER TABLE users
    ADD COLUMN sex              text,
    ADD COLUMN age              smallint,
    ADD COLUMN height_cm        smallint,
    ADD COLUMN activity         text,
    ADD COLUMN goal             text,
    ADD COLUMN target_kcal      integer,
    ADD COLUMN target_protein_g integer,
    ADD CONSTRAINT users_profile_all_or_none CHECK (
        (sex IS NULL) = (target_kcal IS NULL)
        AND (age IS NULL) = (target_kcal IS NULL)
        AND (height_cm IS NULL) = (target_kcal IS NULL)
        AND (activity IS NULL) = (target_kcal IS NULL)
        AND (goal IS NULL) = (target_kcal IS NULL)
        AND (target_protein_g IS NULL) = (target_kcal IS NULL)
    );
