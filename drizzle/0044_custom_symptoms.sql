-- Let people log a symptom that is not in the list: a free-text label plus two new types
-- (other_symptom = how bad, other_positive = how much). Enum values appended last (TiDB rule).
ALTER TABLE `symptoms` MODIFY COLUMN `type` enum('bloating','abdominal_pain','gas','nausea','fatigue','headache','diarrhea','constipation','acid_reflux','vomiting','low_appetite','energy_boost','better_digestion','improved_mood','better_sleep','clearer_skin','reduced_brain_fog','injection_site_reaction','dizziness','racing_heart','flushing','water_retention','joint_pain','less_food_noise','fewer_cravings','better_recovery','skin_sensitivity','poor_sleep','jitteriness','other_symptom','other_positive') NOT NULL;
ALTER TABLE `symptoms` ADD `customLabel` varchar(60);
