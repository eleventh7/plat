SELECT i.name, fi.role FROM food_ingredient fi
JOIN ingredient i ON i.id = fi.ingredient_id
WHERE fi.food_id = ? ORDER BY fi.role, i.name
