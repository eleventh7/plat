type Selection = {
  id: number;
  ingredients: { name: string; role: string }[];
  shared: { id: number; ingredients: string[] }[];
};

export type RankingSettings = {
  direct_points: number;
  ingredient_points: number;
  decay: number;
};

// One instance per page. No click history or persistent storage.
export class Interest {
  private readonly settings: RankingSettings;

  constructor(settings: RankingSettings) {
    this.settings = settings;
  }

  private direct = new Map<number, number>();
  private ingredients = new Map<string, number>();
  private matches = new Map<number, Set<string>>();

  record(food: Selection) {
    for (const [id, score] of this.direct) this.direct.set(id, score * this.settings.decay);
    for (const [name, score] of this.ingredients) this.ingredients.set(name, score * this.settings.decay);
    this.direct.set(food.id, (this.direct.get(food.id) ?? 0) + 1);

    // Secondary ingredients can be searched but do not signal preferences.
    const names = new Set(food.ingredients.filter(i => i.role === '주재료').map(i => i.name));
    this.matches.set(food.id, names);
    for (const name of names) this.ingredients.set(name, (this.ingredients.get(name) ?? 0) + 1);
    for (const other of food.shared) {
      const known = this.matches.get(other.id) ?? new Set<string>();
      for (const name of other.ingredients) if (names.has(name)) known.add(name);
      this.matches.set(other.id, known);
    }
  }

  bonus(id: number) {
    // One ambiguous click alone supplies no ingredient preference. Use the
    // strongest repeated signal so long ingredient lists have no advantage.
    let strongest = 0;
    for (const name of this.matches.get(id) ?? []) {
      strongest = Math.max(strongest, this.ingredients.get(name) ?? 0);
    }
    return this.settings.direct_points * (this.direct.get(id) ?? 0)
      + this.settings.ingredient_points * Math.max(0, strongest - 1);
  }
}
