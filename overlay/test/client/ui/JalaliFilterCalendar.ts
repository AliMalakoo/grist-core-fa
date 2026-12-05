import { setGlobals } from "app/client/lib/browserGlobals";
import { ColumnFilter } from "app/client/models/ColumnFilter";
import { ColumnFilterCalendarView } from "app/client/ui/ColumnFilterCalendarView";
import { IColumnFilterViewType } from "app/client/ui/ColumnFilterMenu";

import { assert } from "chai";
import { dom, Observable } from "grainjs";
import { popGlobals, pushGlobals } from "grainjs/dist/cjs/lib/browserGlobals";
import { JSDOM, VirtualConsole } from "jsdom";

describe("Jalali filter calendar", function() {
  it("sets the chosen Gregorian bound from the Jalali day and keeps the range ordered", async function() {
    const win = new JSDOM("<!doctype html><html dir='rtl'><body></body></html>", {
      url: "https://example.org/", virtualConsole: new VirtualConsole(),
    }).window;
    pushGlobals(win);
    const previous = setGlobals(win as any);
    const oldDocument = (global as any).document;
    (global as any).document = win.document;
    try {
      const filter = ColumnFilter.create(null, JSON.stringify({ min: 1774051200, max: 1774051200 }), "Date");
      const selected = Observable.create<"min" | "max" | null>(null, "min");
      const view = ColumnFilterCalendarView.create(null, {
        viewTypeObs: Observable.create<IColumnFilterViewType>(null, "calendarView"),
        selectedBoundObs: selected, columnFilter: filter, jalali: true,
      });
      const element = view.buildDom();
      win.document.body.appendChild(element);
      filter.max.set(Date.parse("2026-03-23T00:00:00Z") / 1000);
      const days = Array.from(element.querySelectorAll("button"));
      const first = days.find(el => el.textContent === "۱");
      const middle = days.find(el => el.textContent === "۲");
      const last = days.find(el => el.textContent === "۳");
      assert.match(first!.className, /-range-start/);
      assert.match(middle!.className, /-range/);
      assert.match(last!.className, /-range-end/);
      const day = middle;
      assert.isOk(day);
      day!.click();
      await new Promise(resolve => setTimeout(resolve, 5));
      assert.equal(filter.min.get(), Date.parse("2026-03-22T00:00:00Z") / 1000);
      assert.equal(filter.max.get(), Date.parse("2026-03-23T00:00:00Z") / 1000);
      view.dispose();
      filter.dispose();
      dom.domDispose(element);
    } finally {
      (global as any).document = oldDocument;
      setGlobals(previous);
      popGlobals();
    }
  });
});
