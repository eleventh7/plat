import catalog from './catalog.json';

export default {
  fetch(request) {
    const url = new URL(request.url);
    if (request.method !== 'GET') {
      return new Response(null, { status: 405, headers: { Allow: 'GET' } });
    }
    if (url.pathname === '/api/foods') {
      const term = (url.searchParams.get('ingredient') ?? '').trim().toLowerCase();
      if (term.length > 80) return Response.json({ detail: '검색어는 80자 이내로 입력하세요.' }, { status: 422 });
      return Response.json(catalog.foods.filter(food => !term ||
        [food.name, food.city, food.country].some(value => value.includes(term)) ||
        catalog.details[food.id].ingredients.some(i => i.name.toLowerCase().includes(term))));
    }
    const match = url.pathname.match(/^\/api\/foods\/(\d+)$/);
    const food = match && catalog.details[match[1]];
    if (food) {
      const term = url.searchParams.get('ingredient')?.trim();
      if (!term || !food.ingredients.some(i => i.name === term)) return Response.json(food);
      const links = new Map(food.shared.map(link => [link.id, link]));
      for (const { id, name, lat, lng } of catalog.foods) {
        if (id === food.id || !catalog.details[id].ingredients.some(i => i.name === term)) continue;
        const ingredients = links.get(id)?.ingredients ?? [];
        if (!ingredients.includes(term)) {
          links.set(id, { id, name, lat, lng, ingredients: [...ingredients, term] });
        }
      }
      const shared = [...links.values()].sort((a, b) => b.ingredients.length - a.ingredients.length || a.id - b.id);
      return Response.json({ ...food, shared });
    }
    return Response.json({ detail: '찾을 수 없습니다' }, { status: 404 });
  }
};
