SELECT f.id, f.name, c.lat, c.lng, GROUP_CONCAT(mine.category) AS categories
FROM food_category mine JOIN food_category other
  ON other.category = mine.category AND other.food_id != mine.food_id
JOIN food f ON f.id = other.food_id JOIN city c ON c.id = f.city_id
WHERE mine.food_id = ? GROUP BY f.id ORDER BY f.id
