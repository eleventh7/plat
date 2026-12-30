SELECT t.title, t.description, t.materials, s.step_no, s.instruction
FROM recipe r
JOIN recipe_translation t ON t.recipe_id=r.id AND t.locale='en'
JOIN recipe_step_translation s ON s.recipe_id=t.recipe_id AND s.locale=t.locale
WHERE r.food_id=? AND r.id=11000+r.food_id
ORDER BY s.step_no
