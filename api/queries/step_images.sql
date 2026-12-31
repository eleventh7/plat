SELECT i.step_no, i.image_url, i.source_name, i.source_url
FROM recipe_step_image i
JOIN recipe r ON r.id=i.recipe_id
WHERE r.food_id=? AND r.id=11000+r.food_id
ORDER BY i.step_no
