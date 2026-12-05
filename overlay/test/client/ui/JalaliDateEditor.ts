import { assert } from "chai";

describe("Jalali grid date editor", function() {
  it("saves both typed and picker-formatted dates as numeric UTC dates", function() {
    const previous = (global as any).$;
    (global as any).$ = { fn: {} };
    try {
      // DateEditor patches the optional jQuery datepicker when its module loads.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { DateEditor } = require("app/client/widgets/DateEditor") as typeof import("app/client/widgets/DateEditor");
      const editor: any = {
        textInput: { value: "۱۴۰۵/۰۹/۱۰" }, safeFormat: "YYYY/MM/DD", timezone: "UTC", jalali: true,
      };
      assert.equal(DateEditor.prototype.getCellValue.call(editor), Date.parse("2026-12-01T00:00:00Z") / 1000);
      editor.textInput.value = (DateEditor.prototype as any)._formatJalali.call(editor, { jy: 1405, jm: 5, jd: 25 });
      assert.equal(DateEditor.prototype.getCellValue.call(editor), Date.parse("2026-08-16T00:00:00Z") / 1000);
      editor.textInput.value = "not a date";
      assert.equal(DateEditor.prototype.getCellValue.call(editor), "not a date");
      editor.jalali = false;
      editor.textInput.value = "2026/08/16";
      assert.equal(DateEditor.prototype.getCellValue.call(editor), Date.parse("2026-08-16T00:00:00Z") / 1000);
    } finally {
      (global as any).$ = previous;
    }
  });
});
