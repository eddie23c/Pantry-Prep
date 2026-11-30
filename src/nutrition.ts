// Reference nutrition per 100 g (or 100 ml) of the whole pack as sold, for long-life UK foods.
// Used to work out per-pack figures for photo-scanned items from their pack size, instead of
// trusting a guess, and to fill gaps when a barcode product has no nutrition on Open Food Facts.
//
// Sources: typical values from the UK Composition of Foods Integrated Dataset (CoFID, McCance and
// Widdowson, Public Health England / OHID, Open Government Licence) and common UK supermarket labels.
// Tinned foods are given per 100 g of the tin's net weight with any brine or water drained off
// (so a 400 g tin of chickpeas holds about 240 g of chickpeas). Fibre is the label (AOAC) measure.
// Approximate: due a check by a nutrition professional before launch.
import type { OffProduct } from "./off";

export interface Per100 {
  kcal: number;
  protein: number;
  fibre: number;
}

interface Ref extends Per100 {
  id: string;
  kind: string;
  /** Words in the product name that pick this entry over the kind's default. */
  words: string[];
}

// Order matters: the first entry whose word is in the name wins, so specific foods come first.
// The first entry of each kind (with no words needed) is listed in KIND_DEFAULT below.
const REFS: Ref[] = [
  // Fish
  { id: "sardines", kind: "fish", words: ["sardine", "pilchard"], kcal: 200, protein: 19, fibre: 0 },
  { id: "mackerel", kind: "fish", words: ["mackerel"], kcal: 200, protein: 14, fibre: 0 },
  { id: "salmon", kind: "fish", words: ["salmon"], kcal: 140, protein: 20, fibre: 0 },
  { id: "tuna", kind: "fish", words: ["tuna"], kcal: 76, protein: 17, fibre: 0 },
  // Meat
  { id: "cornedbeef", kind: "meat", words: ["corned beef"], kcal: 210, protein: 26, fibre: 0 },
  { id: "luncheon", kind: "meat", words: ["spam", "luncheon", "chopped pork", "pork loaf"], kcal: 280, protein: 13, fibre: 0 },
  { id: "hotdogs", kind: "meat", words: ["hot dog", "frankfurter", "sausages"], kcal: 180, protein: 10, fibre: 0 },
  { id: "chilli", kind: "meat", words: ["chilli", "chili"], kcal: 100, protein: 7, fibre: 2.5 },
  { id: "stew", kind: "meat", words: ["stew", "casserole", "meatballs", "curry", "mince", "steak"], kcal: 100, protein: 7, fibre: 1 },
  { id: "chicken", kind: "meat", words: ["chicken", "ham", "turkey"], kcal: 120, protein: 20, fibre: 0 },
  // Beans and pulses
  { id: "bakedbeans", kind: "beans", words: ["baked bean", "beans in tomato"], kcal: 80, protein: 4.8, fibre: 3.8 },
  { id: "chickpeas", kind: "pulses", words: ["chickpea", "chick pea"], kcal: 70, protein: 4.3, fibre: 3 },
  { id: "lentils", kind: "pulses", words: ["lentil"], kcal: 68, protein: 5, fibre: 2.5 },
  { id: "beans", kind: "pulses", words: ["kidney", "black bean", "butter bean", "cannellini", "borlotti", "pinto", "mixed bean", "haricot"], kcal: 62, protein: 4.2, fibre: 3.8 },
  // Nuts
  { id: "peanutbutter", kind: "nutbutter", words: ["peanut butter", "nut butter", "almond butter"], kcal: 600, protein: 24, fibre: 6.5 },
  { id: "seeds", kind: "nuts", words: ["seed"], kcal: 580, protein: 22, fibre: 6 },
  { id: "nuts", kind: "nuts", words: ["nut", "peanut", "almond", "cashew"], kcal: 600, protein: 21, fibre: 7 },
  // Fruit and veg
  { id: "tomatoes", kind: "tomatoes", words: ["tomato"], kcal: 21, protein: 1.1, fibre: 1 },
  { id: "sweetcorn", kind: "veg", words: ["sweetcorn", "corn"], kcal: 66, protein: 2.2, fibre: 2 },
  { id: "peas", kind: "veg", words: ["pea"], kcal: 47, protein: 3.3, fibre: 3.3 },
  { id: "carrots", kind: "veg", words: ["carrot"], kcal: 20, protein: 0.4, fibre: 1.7 },
  { id: "mixedveg", kind: "veg", words: ["mixed veg", "veg", "spinach", "mushroom", "green bean", "beetroot"], kcal: 30, protein: 1.5, fibre: 2 },
  { id: "fruitsyrup", kind: "fruit", words: ["in syrup", "light syrup"], kcal: 70, protein: 0.4, fibre: 1 },
  { id: "fruit", kind: "fruit", words: ["peach", "pear", "pineapple", "apricot", "mandarin", "fruit cocktail", "fruit salad", "prune"], kcal: 47, protein: 0.4, fibre: 1.2 },
  { id: "apricotsdried", kind: "driedfruit", words: ["dried apricot", "apricot"], kcal: 180, protein: 4, fibre: 6 },
  { id: "dates", kind: "driedfruit", words: ["date", "fig", "prune"], kcal: 270, protein: 2.5, fibre: 7 },
  { id: "raisins", kind: "driedfruit", words: ["raisin", "sultana", "currant", "dried fruit", "mixed fruit"], kcal: 290, protein: 2.2, fibre: 3.5 },
  { id: "juice", kind: "juice", words: ["juice"], kcal: 45, protein: 0.6, fibre: 0.1 },
  { id: "tomsoup", kind: "soup", words: ["tomato"], kcal: 55, protein: 0.9, fibre: 0.6 },
  { id: "lentilsoup", kind: "soup", words: ["lentil", "bean", "minestrone", "broth", "scotch"], kcal: 50, protein: 2.5, fibre: 1.6 },
  { id: "vegsoup", kind: "soup", words: ["soup"], kcal: 45, protein: 1.5, fibre: 1.3 },
  // Starchy
  { id: "potatoes", kind: "potatoes", words: ["potato"], kcal: 41, protein: 1.1, fibre: 1.1 },
  { id: "oats", kind: "oats", words: ["oat", "porridge"], kcal: 375, protein: 11, fibre: 9 },
  { id: "oatcakes", kind: "crackers", words: ["oatcake"], kcal: 450, protein: 11, fibre: 8 },
  { id: "ricecakes", kind: "crackers", words: ["rice cake", "corn cake"], kcal: 380, protein: 8, fibre: 3 },
  { id: "crackers", kind: "crackers", words: ["cracker", "crispbread", "breadstick"], kcal: 440, protein: 9.5, fibre: 3 },
  { id: "wheatbisks", kind: "cereal", words: ["wheat biscuit", "weetabix", "wheat bisk", "shredded wheat", "bran"], kcal: 362, protein: 12, fibre: 10 },
  { id: "cereal", kind: "cereal", words: ["cereal", "flakes", "muesli", "granola"], kcal: 380, protein: 8, fibre: 4 },
  { id: "wraps", kind: "wraps", words: ["wrap", "tortilla", "flatbread", "pitta"], kcal: 300, protein: 8, fibre: 3 },
  { id: "pastasauce", kind: "pasta", words: ["hoops", "spaghetti in", "ravioli", "in tomato sauce", "macaroni cheese"], kcal: 70, protein: 2.3, fibre: 0.8 },
  { id: "pasta", kind: "pasta", words: ["pasta", "spaghetti", "penne", "fusilli", "macaroni"], kcal: 355, protein: 12, fibre: 3 },
  { id: "ricepouch", kind: "rice", words: ["pouch", "microwave", "cooked", "ready", "express"], kcal: 160, protein: 3.2, fibre: 0.8 },
  { id: "rice", kind: "rice", words: ["rice", "couscous"], kcal: 355, protein: 7.5, fibre: 1 },
  { id: "noodles", kind: "noodles", words: ["noodle", "ramen"], kcal: 450, protein: 9, fibre: 2 },
  // Dairy and alternatives
  { id: "milkpowder", kind: "milk", words: ["powder", "dried milk", "dried skimmed"], kcal: 350, protein: 36, fibre: 0 },
  { id: "evaporated", kind: "milk", words: ["evaporated"], kcal: 150, protein: 8, fibre: 0 },
  { id: "plantdrink", kind: "milk", words: ["oat", "soya", "soy", "almond", "coconut", "rice drink"], kcal: 45, protein: 1.5, fibre: 0.8 },
  { id: "wholemilk", kind: "milk", words: ["whole"], kcal: 63, protein: 3.4, fibre: 0 },
  { id: "uht", kind: "milk", words: ["milk"], kcal: 46, protein: 3.5, fibre: 0 },
  { id: "custard", kind: "pudding", words: ["custard"], kcal: 100, protein: 3, fibre: 0 },
  { id: "ricepud", kind: "pudding", words: ["rice pudding", "semolina", "pudding"], kcal: 90, protein: 3.3, fibre: 0.2 },
  // Extras
  { id: "oil", kind: "oil", words: ["oil"], kcal: 820, protein: 0, fibre: 0 },
  { id: "jam", kind: "honey", words: ["jam", "marmalade", "preserve", "conserve"], kcal: 250, protein: 0.4, fibre: 0.5 },
  { id: "honey", kind: "honey", words: ["honey", "syrup"], kcal: 330, protein: 0.3, fibre: 0 },
  { id: "darkchoc", kind: "snack", words: ["dark choc"], kcal: 570, protein: 8, fibre: 10 },
  { id: "chocolate", kind: "snack", words: ["chocolate"], kcal: 530, protein: 7, fibre: 2 },
  { id: "biscuits", kind: "snack", words: ["biscuit", "cookie", "digestive", "shortbread", "flapjack"], kcal: 480, protein: 6, fibre: 2.5 },
  { id: "bars", kind: "snack", words: ["bar"], kcal: 420, protein: 6, fibre: 5 },
];

/** When no word matches, the typical food of each kind. */
const KIND_DEFAULT: Record<string, string> = {
  fish: "tuna", meat: "stew", beans: "bakedbeans", pulses: "beans", nutbutter: "peanutbutter", nuts: "nuts",
  tomatoes: "tomatoes", veg: "mixedveg", fruit: "fruit", driedfruit: "raisins", juice: "juice", soup: "vegsoup",
  potatoes: "potatoes", oats: "oats", crackers: "crackers", cereal: "cereal", wraps: "wraps", pasta: "pasta",
  rice: "ricepouch", noodles: "noodles", milk: "uht", pudding: "ricepud", oil: "oil", honey: "honey", snack: "bars",
};

const BY_ID = Object.fromEntries(REFS.map((r) => [r.id, r]));

/** The reference food for a product, from its kind and name, or null if the kind is unknown. */
export function referenceFor(kind: string | null, name: string): (Per100 & { id: string }) | null {
  if (!kind || !KIND_DEFAULT[kind]) return null;
  const n = ` ${name.toLowerCase()} `;
  const hit = REFS.find((r) => r.kind === kind && r.words.some((w) => n.includes(w)));
  return hit || BY_ID[KIND_DEFAULT[kind]];
}

const num = (v: unknown) => {
  const x = typeof v === "string" ? parseFloat(v) : Number(v);
  return Number.isFinite(x) && x >= 0 ? x : 0;
};

/** Pack size in grams or millilitres, from the structured field or the label text ("4 x 400 g"). */
export function packSize(p: Pick<OffProduct, "quantity" | "product_quantity" | "product_quantity_unit">): number {
  const q = num(p.product_quantity);
  const unit = (p.product_quantity_unit || "g").toLowerCase();
  if (q > 0) return unit === "kg" || unit === "l" ? q * 1000 : unit === "cl" ? q * 10 : q;
  const m = (p.quantity || "").toLowerCase().replace(",", ".").match(/(?:(\d+)\s*[x×]\s*)?(\d+(?:\.\d+)?)\s*(kg|g|ml|cl|l)\b/);
  if (!m) return 0;
  const mult = m[1] ? Number(m[1]) : 1;
  const unitMult = ({ kg: 1000, l: 1000, cl: 10 } as Record<string, number>)[m[3]] ?? 1;
  return mult * Number(m[2]) * unitMult;
}

/** Grams or millilitres in a pack, read from text like "400 g tin", "4 x 400g" or "1 L". 0 if not stated. */
export function packGrams(pack: string): number {
  return packSize({ quantity: pack });
}

export interface PackNutrition extends Per100 {
  /** Which reference food the figures came from. */
  ref: string;
  grams: number;
}

/** Per-pack figures from the reference table, or null when the kind or the pack size is unknown. */
export function packNutrition(kind: string | null, name: string, pack: string): PackNutrition | null {
  const grams = packGrams(pack);
  let ref = referenceFor(kind, `${name} ${pack}`);
  if (!ref || !grams) return null;
  if (ref.id === "ricepouch" && grams >= 500 && !/pouch|microwave|cooked|ready|express/i.test(`${name} ${pack}`)) ref = BY_ID.rice;
  const per = (v: number) => Math.round((v * grams) / 100);
  return { ref: ref.id, grams, kcal: per(ref.kcal), protein: per(ref.protein), fibre: per(ref.fibre) };
}
