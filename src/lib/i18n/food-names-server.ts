import "server-only";
import { FOOD_NAMES_EN, PORTIONS_EN } from "./en/food-names";
import type { FoodDict } from "./food-names";
import type { Locale } from "./locale";

/** Los nombres de alimentos para este idioma. En español no se manda nada. */
export const foodDict = (locale: Locale): FoodDict | undefined => (locale === "en-US" ? { names: FOOD_NAMES_EN, portions: PORTIONS_EN } : undefined);
