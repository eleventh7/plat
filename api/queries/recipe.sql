SELECT r.title, prep.instruction AS materials, s.step_no, s.instruction
FROM recipe r
JOIN recipe_step prep ON prep.recipe_id=r.id AND prep.step_no=0
JOIN recipe_step s ON s.recipe_id=r.id AND s.step_no>0
WHERE r.food_id=? AND r.id=11000+r.food_id
ORDER BY s.step_no
