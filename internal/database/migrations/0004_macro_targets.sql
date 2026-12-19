-- Carb and fat targets, in grams with one decimal place (numeric, never float).
-- Existing users get the suggested values: fat is 27.5% of their calorie target
-- at 9 kcal/g, carbs the calories left after protein and fat at 4 kcal/g.
ALTER TABLE users
    ADD COLUMN target_carbs_g numeric(5, 1),
    ADD COLUMN target_fat_g   numeric(5, 1);

UPDATE users
   SET target_fat_g = round(target_kcal * 0.275 / 9, 1)
 WHERE target_kcal IS NOT NULL;

UPDATE users
   SET target_carbs_g = greatest(0, round((target_kcal - 4 * target_protein_g - 9 * target_fat_g) / 4, 1))
 WHERE target_kcal IS NOT NULL;

ALTER TABLE users
    ADD CONSTRAINT users_macro_targets_all_or_none CHECK (
        (target_carbs_g IS NULL) = (target_kcal IS NULL)
        AND (target_fat_g IS NULL) = (target_kcal IS NULL)
    );
