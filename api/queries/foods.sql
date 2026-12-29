SELECT f.id, f.name, f.description, f.image_url,
       f.map_priority, f.map_min_zoom, f.map_max_size, f.map_icon,
       c.name AS city, c.lat, c.lng, co.name AS country
FROM food f
JOIN city c ON c.id = f.city_id
JOIN country co ON co.id = c.country_id
WHERE ?1 = '' OR instr(f.name, ?1) OR instr(co.name, ?1) OR instr(c.name, ?1)
   OR f.id IN (SELECT fi.food_id FROM ingredient i
               JOIN food_ingredient fi ON fi.ingredient_id = i.id WHERE instr(i.name, ?1))
ORDER BY f.id
