SELECT f.id, f.name, c.lat, c.lng, GROUP_CONCAT(i.name, ',') AS ingredients
FROM (SELECT mine.ingredient_id, other.food_id
      FROM food_ingredient mine
      JOIN food_ingredient other
        ON other.ingredient_id = mine.ingredient_id AND other.food_id != mine.food_id
      WHERE mine.food_id = ?
        AND mine.role != '반죽 재료' AND other.role != '반죽 재료'
        AND ((mine.role='주재료' AND other.role='주재료')
             OR mine.ingredient_id IN (SELECT id FROM ingredient WHERE name=?))
      ORDER BY mine.ingredient_id) s
JOIN ingredient i ON i.id = s.ingredient_id
JOIN food f ON f.id = s.food_id
JOIN city c ON c.id = f.city_id
GROUP BY f.id ORDER BY COUNT(*) DESC, f.id
