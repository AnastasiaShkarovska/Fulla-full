/**
 * Season and weather in the swipe feed (ADR-0031 п. 4). The season comes from the date; the
 * server adds the weather of the buyer's place («сезонний профіль», GET /api/feed/signals) —
 * never coordinates. Without the server's answer the feed uses the season of this device's date.
 * Pure functions only.
 */
import type { FeedSignals, ProductCategory } from "../../api/types";
import { categoryOf } from "../../shared/categories";
import {
  FEED_RULES,
  SEASON_BY_MONTH,
  SEASON_CLOTHES,
  WEATHER_CLOTHES,
  type ClothesGroup,
  type Season,
} from "./feedRules";

/** What the ranking knows about the season and the weather. */
export interface SeasonalProfile {
  season: Season;
  /** null: no forecast (the season alone counts). */
  weather: "COLD" | "HOT" | "MILD" | null;
  rain: boolean;
}

/** The season of a date in Ukraine (by its month on this device). */
export function seasonOf(date: Date): Season {
  return SEASON_BY_MONTH[date.getMonth()]!;
}

/** The server's profile, or the season of `now` alone when there is none. */
export function seasonalProfile(
  signals: FeedSignals | undefined,
  now: Date,
): SeasonalProfile {
  if (signals === undefined) {
    return { season: seasonOf(now), weather: null, rain: false };
  }
  return {
    season: signals.season,
    weather: signals.weather,
    rain: signals.rain,
  };
}

type SeasonCard = { name: string; category?: ProductCategory };

/** Is the card one of the group: by its category or by a word of its name. */
/** Does `word` start one of the words of `name` (not only sit inside one)? */
function startsAWord(name: string, word: string): boolean {
  let at = name.indexOf(word);
  while (at !== -1) {
    if (at === 0 || !/[\p{L}\p{N}']/u.test(name[at - 1]!)) return true;
    at = name.indexOf(word, at + 1);
  }
  return false;
}

export function inGroup(card: SeasonCard, group: ClothesGroup): boolean {
  if (group.categories.includes(categoryOf(card))) return true;
  const name = card.name.toLocaleLowerCase("uk").replace(/[’ʼ`]/g, "'");
  // Only at the start of a word: «вовн» is wool, never the middle of «бавовняна» (cotton).
  return group.words.some((word) => startsAWord(name, word));
}

/**
 * The card's factor for the season and the weather, and whether it is «Для холодної погоди».
 * Season ×seasonBoost; cold, hot or rain each ×weatherBoost on top (at most once per kind).
 */
export function seasonalFactor(
  card: SeasonCard,
  profile: SeasonalProfile,
): { factor: number; cold: boolean } {
  let factor = 1;
  if (inGroup(card, SEASON_CLOTHES[profile.season]))
    factor *= FEED_RULES.seasonBoost;
  let cold = false;
  if (profile.weather === "COLD" && inGroup(card, WEATHER_CLOTHES.COLD)) {
    factor *= FEED_RULES.weatherBoost;
    cold = true;
  }
  if (profile.weather === "HOT" && inGroup(card, WEATHER_CLOTHES.HOT)) {
    factor *= FEED_RULES.weatherBoost;
  }
  if (profile.rain && inGroup(card, WEATHER_CLOTHES.RAIN)) {
    factor *= FEED_RULES.weatherBoost;
  }
  return { factor, cold };
}
