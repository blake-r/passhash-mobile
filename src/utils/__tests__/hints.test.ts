import { filterHints } from "../hints";
import { parseKeeperText, serializeKeeperData } from "../keeper";

describe("filterHints", () => {
  it("lists every kept tag in file order when nothing is typed", () => {
    const data = parseKeeperText("zebra=D8\nbank=D8\nalpha=D8");
    const tags = filterHints("", data).map((keepObj) => keepObj.tag);
    expect(tags).toEqual(["alpha", "bank", "zebra"]);
  });

  it("orders prefix tags the way the exported file does", () => {
    const text = "bank2=D8\nbank=D8";
    const data = parseKeeperText(text);
    const tags = filterHints("", data).map((keepObj) => keepObj.tag);
    const fileOrder = serializeKeeperData(data)
      .split("\n")
      .map((line) => line.split("=")[0]);
    expect(tags).toEqual(fileOrder);
  });

  it("still ranks typed matches by exactness and length", () => {
    const data = parseKeeperText("bank.example=D8\nbank=D8\nmybank=D8");
    expect(filterHints("bank", data).map((keepObj) => keepObj.tag)).toEqual(["bank", "bank.example", "mybank"]);
  });

  it("returns nothing when no tag matches", () => {
    const data = parseKeeperText("bank=D8");
    expect(filterHints("zzz", data)).toEqual([]);
  });
});
