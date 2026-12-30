-- Triggerplate, internal use only. Run as a single read-only statement on TiDB/MySQL 8.
-- Rolling 30-day signup cohort. Excludes admin, reserved example.com accounts and
-- unfinished registrations. No diary contents, contact details or IDs in the output.
-- Age starts at account creation, independent of later changes to the terms.
-- Denominators include only accounts old enough to finish the entire window.
-- Day 3 is [72,96) hours, day 7 is [168,192) hours. A return means saving a
-- meal or symptom, including a positive entry. Simply opening the app doesn't count.
-- Use createdAt, never the backdatable loggedAt. Deleted entries no longer count.
WITH clock AS (
  SELECT UNIX_TIMESTAMP() AS as_of
), cohort AS (
  SELECT u.id, UNIX_TIMESTAMP(u.createdAt) AS joined, c.as_of
  FROM users u CROSS JOIN clock c
  WHERE u.role = 'user'
    AND u.termsAcceptedAt IS NOT NULL AND u.birthDate IS NOT NULL
    AND (u.email IS NULL OR LOWER(u.email) NOT LIKE '%@example.com')
    AND UNIX_TIMESTAMP(u.createdAt) BETWEEN c.as_of - 30 * 86400 AND c.as_of
), saves AS (
  SELECT m.userId, UNIX_TIMESTAMP(m.createdAt) - c.joined AS age_s, 1 AS meal
  FROM cohort c JOIN meals m ON m.userId = c.id
  WHERE UNIX_TIMESTAMP(m.createdAt) BETWEEN c.joined AND c.as_of
  UNION ALL
  SELECT s.userId, UNIX_TIMESTAMP(s.createdAt) - c.joined, 0
  FROM cohort c JOIN symptoms s ON s.userId = c.id
  WHERE UNIX_TIMESTAMP(s.createdAt) BETWEEN c.joined AND c.as_of
), activity AS (
  SELECT c.id, c.as_of - c.joined AS age_s,
    MAX(CASE WHEN s.meal = 1 THEN 1 ELSE 0 END) AS ever_meal,
    MAX(CASE WHEN s.meal = 1 AND s.age_s < 86400 THEN 1 ELSE 0 END) AS first_day,
    MAX(CASE WHEN s.age_s >= 3 * 86400 AND s.age_s < 4 * 86400 THEN 1 ELSE 0 END) AS d3,
    MAX(CASE WHEN s.age_s >= 7 * 86400 AND s.age_s < 8 * 86400 THEN 1 ELSE 0 END) AS d7
  FROM cohort c LEFT JOIN saves s ON s.userId = c.id
  GROUP BY c.id, c.as_of, c.joined
), counts AS (
  SELECT COUNT(*) AS signups, COALESCE(SUM(ever_meal), 0) AS logged_a_meal,
    COUNT(CASE WHEN age_s >= 86400 THEN 1 END) AS eligible_24h,
    COUNT(CASE WHEN age_s >= 86400 AND first_day = 1 THEN 1 END) AS first_meal_users_24h,
    COUNT(CASE WHEN age_s >= 4 * 86400 THEN 1 END) AS eligible_d3,
    COUNT(CASE WHEN age_s >= 4 * 86400 AND d3 = 1 THEN 1 END) AS active_d3,
    COUNT(CASE WHEN age_s >= 8 * 86400 THEN 1 END) AS eligible_d7,
    COUNT(CASE WHEN age_s >= 8 * 86400 AND d7 = 1 THEN 1 END) AS active_d7
  FROM activity
)
SELECT signups, logged_a_meal,
  eligible_24h, first_meal_users_24h, ROUND(100.0 * first_meal_users_24h / NULLIF(eligible_24h, 0), 1) AS first_meal_pct_24h,
  eligible_d3, active_d3, ROUND(100.0 * active_d3 / NULLIF(eligible_d3, 0), 1) AS active_pct_d3,
  eligible_d7, active_d7, ROUND(100.0 * active_d7 / NULLIF(eligible_d7, 0), 1) AS active_pct_d7
FROM counts;
