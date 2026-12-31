-- Every word of the search has to match the dish, its place, an ingredient or a category.
-- Spaces do not matter, so 김치 찌개 also finds 김치찌개. Whole-phrase matches come first.
WITH RECURSIVE word(value, rest) AS (
  SELECT '', trim(?1) || ' '
  UNION ALL
  SELECT substr(rest, 1, instr(rest, ' ') - 1), substr(rest, instr(rest, ' ') + 1) FROM word WHERE rest != ''
), catalog AS (
  SELECT f.id, f.name, f.description, f.image_url,
         f.map_priority, f.map_min_zoom, f.map_max_size, f.map_icon,
         c.name AS city, c.lat, c.lng, co.name AS country,
         (SELECT group_concat(CASE WHEN g.family IS NULL THEN fc.category
                    ELSE g.family || ' › ' || fc.category END, ', ')
          FROM food_category fc LEFT JOIN category_group g ON g.category=fc.category
          WHERE fc.food_id=f.id) AS classification,
         -- char(31) keeps a match from running from one field into the next.
         char(31) || replace(f.name || char(31) || co.name || char(31) || c.name
           || CASE WHEN co.name='튀르키예' THEN char(31) || '터키' ELSE '' END
           || char(31) || coalesce((SELECT group_concat(i.name, char(31)) FROM food_ingredient fi
                JOIN ingredient i ON i.id = fi.ingredient_id WHERE fi.food_id=f.id), '')
           || char(31) || coalesce((SELECT group_concat(fc.category || char(31) || coalesce(g.family, ''), char(31))
                FROM food_category fc LEFT JOIN category_group g ON g.category=fc.category
                WHERE fc.food_id=f.id), ''), ' ', '') AS search_text
  FROM food f
  JOIN city c ON c.id = f.city_id
  JOIN country co ON co.id = c.country_id
)
SELECT id, name, description, image_url, map_priority, map_min_zoom, map_max_size, map_icon,
       city, lat, lng, country, classification
FROM catalog
WHERE instr(search_text, replace(?1, ' ', ''))
   OR NOT EXISTS (SELECT 1 FROM word WHERE value != '' AND NOT instr(search_text, value))
ORDER BY instr(search_text, replace(?1, ' ', '')) = 0, id
