import NumberParse from "app/common/NumberParse";
import { createFormatter } from "app/common/ValueFormatter";

import { assert } from "chai";

describe("Persian currency formatting", function() {
  it("places rial and toman before the numeric run with one space", function() {
    for (const [currency, word] of [["IRR", "ریال"], ["IRT", "تومان"]]) {
      const fmt = createFormatter("Numeric", { numMode: "currency", currency }, { locale: "en-US" });
      assert.equal(fmt.formatAny(1234), `\u2066${word} 1,234\u2069`);
      assert.equal(fmt.formatAny(-1234), `\u2066${word} -1,234\u2069`);
    }
  });
  it("parses its own formatted rial and toman in Persian and English locales", function() {
    for (const locale of ["en-US", "fa-IR"]) {
      for (const currency of ["IRR", "IRT"]) {
        const formatter = createFormatter("Numeric", { numMode: "currency", currency }, { locale });
        const parser = new NumberParse(locale, currency);
        for (const value of [1234, -1234]) {
          assert.equal(parser.parse(formatter.formatAny(value))?.result, value);
        }
      }
    }
  });
});
