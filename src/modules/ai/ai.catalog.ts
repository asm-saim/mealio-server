import { collections } from "../../config/db.js";
import { PUBLIC_PACKAGE_MATCH } from "../../utils/publicMatch.js";
import { MANAGER_LOOKUP, MANAGER_NAME } from "../admin/constants.js";

export interface CatalogItem {
  id: string;
  name: string;
  category: string;
  caterer: string;
  pricePerPerson: number;
  minGuests: number;
  image: string;
  about: string;
  menu: Record<string, string[]>; // food type -> item names
}

type Row = {
  _id: unknown;
  name: string;
  description: string;
  image: string;
  pricePerPerson: number;
  minGuests: number;
  menuItems?: { name: string; category: string }[];
  categoryName?: string;
  caterer?: string;
};

const FOOD_LABELS: Record<string, string> = {
  appetizer: "Appetizer",
  main_course: "Main Course",
  side: "Side",
  dessert: "Dessert",
  beverage: "Beverage",
};

const CACHE_MS = 60_000;
let cache: { at: number; items: CatalogItem[] } | null = null;

export async function getCatalog(): Promise<CatalogItem[]> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.items;

  const rows = await collections
    .packages()
    .aggregate<Row>([
      { $match: PUBLIC_PACKAGE_MATCH },
      { $sort: { isFeatured: -1, createdAt: -1, _id: -1 } },
      { $limit: 40 },
      { $lookup: { from: "categories", localField: "categoryId", foreignField: "_id", as: "category" } },
      MANAGER_LOOKUP,
      {
        $project: {
          name: 1,
          description: 1,
          image: 1,
          pricePerPerson: 1,
          minGuests: 1,
          "menuItems.name": 1,
          "menuItems.category": 1,
          categoryName: { $first: "$category.name" },
          caterer: MANAGER_NAME,
        },
      },
    ])
    .toArray();

  const items = rows.map((r): CatalogItem => {
    const menu: Record<string, string[]> = {};
    for (const item of r.menuItems ?? []) {
      (menu[FOOD_LABELS[item.category] ?? "Other"] ??= []).push(item.name);
    }
    return {
      id: String(r._id),
      name: r.name,
      category: r.categoryName ?? "Catering",
      caterer: r.caterer ?? "A Mealio caterer",
      pricePerPerson: r.pricePerPerson,
      minGuests: r.minGuests,
      image: r.image,
      about: r.description.length > 180 ? `${r.description.slice(0, 177)}...` : r.description,
      menu,
    };
  });

  cache = { at: Date.now(), items };
  return items;
}
