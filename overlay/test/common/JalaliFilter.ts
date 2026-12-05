import { makeFilterFunc } from "app/common/ColumnFilterFunc";
import { formatRelBounds, relativeDateToUnixTimestamp } from "app/common/RelativeDates";

import { assert } from "chai";
import moment from "moment-timezone";
import sinon from "sinon";

describe("Jalali relative date filters", function() {
  let clock: sinon.SinonFakeTimers;
  beforeEach(() => { clock = sinon.useFakeTimers(new Date("2026-03-20T12:00:00Z")); });
  afterEach(() => clock.restore());
  const date = (s: string) => moment.utc(s).unix();
  it("uses Jalali year and month boundaries across Nowruz", function() {
    assert.equal(relativeDateToUnixTimestamp([{ unit: "year", quantity: 0, calendar: "jalali" }]),
      date("2025-03-21"));
    assert.equal(relativeDateToUnixTimestamp([{ unit: "year", quantity: 0, endOf: true, calendar: "jalali" }]),
      date("2026-03-20"));
    assert.equal(relativeDateToUnixTimestamp([{ unit: "month", quantity: 1, calendar: "jalali" }]),
      date("2026-03-21"));
    assert.equal(relativeDateToUnixTimestamp([{ unit: "month", quantity: 1, endOf: true, calendar: "jalali" }]),
      date("2026-04-20"));
    assert.equal(relativeDateToUnixTimestamp([{ unit: "month", quantity: 0 }]),
      date("2026-03-01"));
  });
  it("starts weeks on Saturday and preserves offsets", function() {
    assert.equal(relativeDateToUnixTimestamp([{ unit: "week", quantity: 0, calendar: "jalali" }]),
      date("2026-03-14"));
    assert.equal(relativeDateToUnixTimestamp([{ unit: "week", quantity: 0, endOf: true, calendar: "jalali" }]),
      date("2026-03-20"));
    assert.equal(relativeDateToUnixTimestamp([
      { unit: "week", quantity: 0, calendar: "jalali" }, { unit: "day", quantity: 2 },
    ]),
    date("2026-03-16"));
    assert.equal(formatRelBounds([{ unit: "week", quantity: 0, calendar: "jalali" }]),
      "شروع این هفته");
  });
  it("interprets date bounds in the column timezone west of UTC", function() {
    const tz = "America/Los_Angeles";
    const f = makeFilterFunc({ min: date("2026-03-21"), max: date("2026-03-21") }, `DateTime:${tz}`);
    assert.isFalse(f(moment.tz("2026-03-20 23:59:59", tz).unix()));
    assert.isTrue(f(moment.tz("2026-03-21 00:00:00", tz).unix()));
    assert.isTrue(f(moment.tz("2026-03-21 23:59:59", tz).unix()));
    assert.isFalse(f(moment.tz("2026-03-22 00:00:00", tz).unix()));
  });
});
