import { describe, expect, it } from "vitest";
import {
  classifyTitle,
  genresFromTags,
  shelfGenres,
  tagsFromMusicinfo,
  withBalladVartag,
} from "../src/data/mood-genres";

describe("genre matching", () => {
  it("does not treat a substring as the genre", () => {
    expect(classifyTitle("Little Trap Lake")).toBe("other");
    expect(classifyTitle("popular theme")).toBe("other");
    expect(classifyTitle("ROCKSTAR")).toBe("other");
    expect(classifyTitle("Soul Key")).toBe("other");
    expect(classifyTitle("warehouse dance")).toBe("other");
  });

  it("matches rap, ballad, and the other shelves on a whole word", () => {
    expect(classifyTitle("Boom Rap")).toBe("rap");
    expect(classifyTitle("late night ballad")).toBe("ballad");
    expect(classifyTitle("hip-hop tape")).toBe("hiphop");
    expect(classifyTitle("k-pop night")).toBe("pop");
    expect(classifyTitle("r&b session")).toBe("rnb");
    expect(classifyTitle("heavy metal night")).toBe("metal");
    expect(classifyTitle("punk show")).toBe("rock");
  });

  it("maps Jamendo tags without using the title", () => {
    expect(genresFromTags(["rap", "pop"])).toEqual(["rap", "pop"]);
    expect(genresFromTags(["hip-hop"])).toEqual(["hiphop"]);
    expect(genresFromTags(["trap"])).toEqual(["rap"]);
    expect(genresFromTags(["emotional", "guitar"])).toEqual([]);
    expect(genresFromTags(["metal"])).toEqual(["metal"]);
    expect(genresFromTags(["metalcore"])).toEqual(["metal"]);
    expect(genresFromTags(["filmscore"])).toEqual(["soundtrack"]);
    expect(genresFromTags(["singersongwriter"])).toEqual(["folk"]);
    expect(genresFromTags(["indiepop", "reggae"])).toEqual(["indie", "reggae"]);
  });

  it("uses Jamendo genre tags and ignores mood vartags", () => {
    expect(
      tagsFromMusicinfo({
        tags: { genres: ["hiphop", "pop"], vartags: ["acoustic", "ballad", "emotional"] },
      }),
    ).toEqual(["hiphop", "pop"]);
    expect(tagsFromMusicinfo({ tags: { vartags: ["acoustic", "ballad"] } })).toEqual([]);
  });

  it("adds ballad only from a ballad vartag", () => {
    const info = { tags: { genres: ["pop"], vartags: ["ballad", "acoustic"] } };
    expect(withBalladVartag(genresFromTags(tagsFromMusicinfo(info)), info)).toEqual(["pop", "ballad"]);
    expect(withBalladVartag(["folk"], { tags: { vartags: ["acoustic"] } })).toEqual(["folk"]);
  });

  it("does not copy a rap track onto hip-hop", () => {
    expect(shelfGenres(genresFromTags(["rap", "hiphop", "pop"]))).toEqual(["rap", "pop"]);
    expect(shelfGenres(genresFromTags(["trap", "hiphop"]))).toEqual(["rap"]);
    expect(shelfGenres(genresFromTags(["hiphop"]))).toEqual(["hiphop"]);
  });
});
