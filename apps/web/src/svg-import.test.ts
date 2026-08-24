import { describe, expect, it } from "vitest";

import { parseSvgPoints } from "./svg-import";

describe("editable SVG import helpers", () => {
  it("parses comma and whitespace separated point pairs", () => {
    expect(parseSvgPoints("0,0 10,5\n20 15")).toEqual([
      { x: 0, y: 0 },
      { x: 10, y: 5 },
      { x: 20, y: 15 },
    ]);
  });

  it("ignores an unmatched final coordinate and invalid values", () => {
    expect(parseSvgPoints("1,2 nope 3,4,5")).toEqual([
      { x: 1, y: 2 },
      { x: 3, y: 4 },
    ]);
  });
});
