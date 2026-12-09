import { blockedTitle, classifyTitle, moodGenres } from "./mood-genres";

/** Official MVs whose titles do not contain a genre or feeling word. */
const curatedMoods: Record<string, readonly string[]> = {
  KIvToUOc2Tc: ["party"],
  "-Zj8si-drac": ["party", "workout"],
  nUsrYVxrDwI: ["party"],
  "83C3TZ4Zm_o": ["party"],
  "V2V9-9VhYJo": ["party"],
  "-q_S27LbNKU": ["party", "workout"],
  F7sGJVUrkjQ: ["party"],
  inxzQt78lOk: ["party"],
  D968qfUZMUE: ["party"],
  "4EFxXjiWDOM": ["party", "workout"],
  hbcGx4MGUMg: ["party", "workout"],
  MhbsU2v8jVQ: ["love", "chill"],
  OLaYISTt65E: ["love"],
  z7qcIfoa4L0: ["love", "chill", "acoustic"],
  q4Y9OZp9TlU: ["love", "acoustic"],
  "kPa7bsKwL-c": ["love"],
  U3ASj1L6_sY: ["chill", "acoustic"],
};

const feelings: { mood: string; pattern: RegExp }[] = [
  { mood: "chill", pattern: /(^|[^a-z0-9])chill([^a-z0-9]|$)/i },
  { mood: "love", pattern: /yêu|tình|thương|(^|[^a-z])love|(^|[^a-z])heart/i },
  { mood: "party", pattern: /(^|[^a-z])(club|edm|disco|remix)([^a-z]|$)/i },
  { mood: "workout", pattern: /(^|[^a-z])(gym|workout)([^a-z]|$)/i },
  { mood: "acoustic", pattern: /unplugged/i },
  { mood: "focus", pattern: /(^|[^a-z])(study|lofi|lo-fi)([^a-z]|$)/i },
  { mood: "ambient", pattern: /meditation|thiền/i },
];

export function moodsForVideo(title: string, channelTitle: string, youtubeId: string): string[] {
  const hay = `${title} ${channelTitle}`.toLowerCase();
  if (blockedTitle.test(hay)) return [];
  const found = new Set<string>(curatedMoods[youtubeId] ?? []);
  const genre = classifyTitle(hay);
  if (genre !== "other" && genre !== "skip") {
    for (const [mood, genres] of Object.entries(moodGenres)) {
      if (genres.includes(genre)) found.add(mood);
    }
  }
  const titleHay = title.toLowerCase();
  for (const feeling of feelings) {
    if (feeling.pattern.test(titleHay)) found.add(feeling.mood);
  }
  return [...found];
}
