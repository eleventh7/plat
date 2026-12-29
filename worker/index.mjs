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
    if (food) return Response.json(food);
    return Response.json({ detail: '찾을 수 없습니다' }, { status: 404 });
  }
};
