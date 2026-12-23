import type { CatalogItem } from "./ai.catalog.js";

export interface Needs {
  guests?: number;
  budgetTotal?: number;
  budgetPerPerson?: number;
}

const fmt = (n: number) => n.toLocaleString("en-US");

const MULTIPLIERS: Record<string, number> = { k: 1_000, thousand: 1_000, lakh: 100_000, lac: 100_000 };
const CURRENCY = "(?:bdt|tk\\.?|taka|৳)";
const AMOUNT = "(\\d[\\d,]*(?:\\.\\d+)?)";
const UNIT = "(k|thousand|lakh|lac)";

const GUESTS = /(\d[\d,]*)\s*(?:guests?|people|persons?|pax|attendees?|members?)\b/gi;
const BUDGETS = [
  new RegExp(`(?<![a-z])${CURRENCY}\\s*${AMOUNT}\\s*${UNIT}?(?![a-z])`, "i"),
  new RegExp(`${AMOUNT}\\s*${UNIT}?\\s*${CURRENCY}(?![a-z])`, "i"),
  new RegExp(`budget[^\\d]{0,20}${AMOUNT}\\s*${UNIT}?(?![a-z])`, "i"),
];
const PER_PERSON = /^\s*(?:\/\s*)?(?:per\s*(?:person|head|guest|plate)|a\s*head|each)/i;

const toNumber = (raw: string, unit?: string) => {
  const n = Number(raw.replace(/,/g, ""));
  return Math.round(n * (unit ? (MULTIPLIERS[unit.toLowerCase()] ?? 1) : 1));
};

function findGuests(text: string) {
  let found: number | undefined;
  for (const m of text.matchAll(GUESTS)) {
    const n = Number(m[1].replace(/,/g, ""));
    if (Number.isInteger(n) && n >= 1 && n <= 5000) found = n;
  }
  return found;
}

function findBudget(text: string) {
  for (const re of BUDGETS) {
    const m = re.exec(text);
    if (!m) continue;
    const value = toNumber(m[1], m[2]);
    if (!Number.isFinite(value) || value <= 0) continue;
    return { value, perPerson: PER_PERSON.test(text.slice(m.index + m[0].length)) };
  }
  return null;
}

/** Looks at the customer's recent messages (newest first) for guest count and budget */
export function extractNeeds(messages: { role: string; content: string }[]): Needs {
  const needs: Needs = {};
  const texts = messages
    .filter((m) => m.role === "user")
    .map((m) => m.content)
    .reverse()
    .slice(0, 6);

  for (const text of texts) {
    if (needs.guests === undefined) needs.guests = findGuests(text);
    if (needs.budgetTotal === undefined && needs.budgetPerPerson === undefined) {
      const budget = findBudget(text);
      if (budget) {
        if (budget.perPerson) needs.budgetPerPerson = budget.value;
        else needs.budgetTotal = budget.value;
      }
    }
  }
  return needs;
}

/** Exact figures for the prompt, so the model never has to do arithmetic itself */
export function buildFigures(items: CatalogItem[], needs: Needs): string | null {
  const { guests, budgetTotal, budgetPerPerson } = needs;
  const budget = budgetTotal ?? (guests && budgetPerPerson ? guests * budgetPerPerson : undefined);
  const lines: string[] = [];

  if (guests && budget) {
    const eligible = items.filter((p) => p.minGuests <= guests);
    const total = (p: CatalogItem) => p.pricePerPerson * guests;
    const fits = eligible.filter((p) => total(p) <= budget).sort((a, b) => total(a) - total(b));
    const over = eligible.filter((p) => total(p) > budget).sort((a, b) => total(a) - total(b)).slice(0, 3);

    lines.push(
      `Customer needs ${fmt(guests)} guests with a total budget of ${fmt(budget)} BDT (at most ${fmt(Math.floor(budget / guests))} BDT per person).`
    );
    if (fits.length) {
      lines.push("Packages that FIT (minimum guests met and total within budget):");
      for (const p of fits.slice(0, 8)) {
        lines.push(`- ${p.name} (ID ${p.id}): ${fmt(p.pricePerPerson)} × ${fmt(guests)} = ${fmt(total(p))} BDT`);
      }
    } else {
      lines.push("NO package fits both the guest count and the budget.");
    }
    if (over.length) {
      lines.push("Closest packages OVER budget:");
      for (const p of over) {
        lines.push(
          `- ${p.name} (ID ${p.id}): ${fmt(total(p))} BDT, which is ${fmt(total(p) - budget)} BDT over budget`
        );
      }
    }
    const tooBig = items.filter((p) => p.minGuests > guests).length;
    if (tooBig) lines.push(`${tooBig} package(s) require more than ${fmt(guests)} guests and are not eligible.`);
  } else if (budget && !guests) {
    lines.push(`Customer budget: ${fmt(budget)} BDT in total. The guest count is not known yet.`);
    for (const p of items.slice(0, 12)) {
      const max = Math.floor(budget / p.pricePerPerson);
      lines.push(
        `- ${p.name} (ID ${p.id}): ${max >= p.minGuests ? `affordable for up to ${fmt(max)} guests (minimum ${p.minGuests})` : `NOT affordable, it needs at least ${fmt(p.minGuests * p.pricePerPerson)} BDT`}`
      );
    }
  } else if (budgetPerPerson && !guests) {
    lines.push(`Customer budget: ${fmt(budgetPerPerson)} BDT per person. The guest count is not known yet.`);
    const ok = items.filter((p) => p.pricePerPerson <= budgetPerPerson).slice(0, 8);
    lines.push(ok.length ? "Packages within that price per person:" : "NO package is that cheap per person.");
    for (const p of ok) lines.push(`- ${p.name} (ID ${p.id}): ${fmt(p.pricePerPerson)} BDT per person, minimum ${p.minGuests} guests`);
  } else if (guests) {
    lines.push(`Customer needs ${fmt(guests)} guests. Budget not known yet. Estimated totals:`);
    for (const p of items.filter((p) => p.minGuests <= guests).slice(0, 10)) {
      lines.push(`- ${p.name} (ID ${p.id}): ${fmt(p.pricePerPerson)} × ${fmt(guests)} = ${fmt(p.pricePerPerson * guests)} BDT`);
    }
  } else {
    return null;
  }

  return lines.join("\n");
}
