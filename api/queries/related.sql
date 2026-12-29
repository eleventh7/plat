SELECT f.id, f.name, r.reason, c.lat, c.lng
FROM food_relation r
JOIN food f ON f.id = CASE WHEN r.food_id = ? THEN r.related_food_id ELSE r.food_id END
JOIN city c ON c.id = f.city_id
WHERE r.food_id = ? OR r.related_food_id = ? ORDER BY f.id
