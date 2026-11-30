import { describe, expect, it } from "vitest";
import { amazonSearchUrl, earns, listText, searchTerm, shopRel, shopSearchUrl } from "./shops";

const none = { amazonTag: "", tesco: "", sainsburys: "" };

describe("shop links", () => {
  it("builds search terms from name and pack", () => {
    expect(searchTerm("chickpeas")).toBe("chickpeas 400g tin");
    expect(searchTerm("water5")).toBe("still water 5l");
  });
  it("opens each supermarket's search", () => {
    expect(shopSearchUrl("tesco", "chickpeas 400g tin", none)).toBe("https://www.tesco.com/groceries/en-GB/search?query=chickpeas%20400g%20tin");
    expect(shopSearchUrl("sainsburys", "tuna", none)).toBe("https://www.sainsburys.co.uk/gol-ui/SearchResults/tuna");
  });
  it("wraps supermarket links in an affiliate link only when one is set", () => {
    const aff = { ...none, tesco: "https://www.awin1.com/cread.php?awinmid=1&awinaffid=2&ued={url}" };
    expect(shopSearchUrl("tesco", "tuna", aff)).toBe("https://www.awin1.com/cread.php?awinmid=1&awinaffid=2&ued=" + encodeURIComponent("https://www.tesco.com/groceries/en-GB/search?query=tuna"));
    expect(earns(aff)).toBe(true);
    expect(earns(none)).toBe(false);
  });
  it("adds the Amazon tag only when set, and marks paid links sponsored", () => {
    expect(amazonSearchUrl("wind up FM radio", none)).toBe("https://www.amazon.co.uk/s?k=wind%20up%20FM%20radio");
    expect(amazonSearchUrl("torch", { ...none, amazonTag: "pp-21" })).toBe("https://www.amazon.co.uk/s?k=torch&tag=pp-21");
    expect(shopRel(true)).toBe("sponsored noopener");
  });
  it("writes the list as text", () => {
    expect(listText([{ id: "tuna", n: 2, why: "" }])).toBe("Pantry Prep shopping list\n2 x Tuna chunks (145 g tin)");
    expect(listText([])).toBe("");
  });
});
