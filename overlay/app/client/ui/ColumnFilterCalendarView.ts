import { ColumnFilter } from "app/client/models/ColumnFilter";
import { IColumnFilterViewType } from "app/client/ui/ColumnFilterMenu";
import { JalaliBounds, JalaliCalendar } from "app/client/ui/JalaliCalendar";
import { updateRelativeDate } from "app/client/ui/RelativeDatesOptions";
import { textButton } from "app/client/ui2018/buttons";
import { testId } from "app/client/ui2018/cssVars";
import { IRelativeDateSpec, isRelativeBound } from "app/common/FilterState";
import getCurrentTime from "app/common/getCurrentTime";
import {
  JalaliDate,
  jalaliToday,
  jalaliToUtcSeconds,
  shouldUseJalali,
  unixDaysToJalali,
} from "app/common/jalali";

import { Disposable, dom, Observable, observable, styled } from "grainjs";
import moment from "moment-timezone";

export class ColumnFilterCalendarView extends Disposable {
  private _$el: any;
  // Only used by the Gregorian (bootstrap-datepicker) path; null when the calendar is Jalali.
  private _jalali: JalaliCalendar | null = null;

  constructor(private _opts: {
    viewTypeObs: Observable<IColumnFilterViewType>,
    // Note the invariant: `selectedBoundObs.get() !== null` until this gets disposed.
    selectedBoundObs: Observable<"min" | "max" | null>,
    columnFilter: ColumnFilter,
  }) {
    super();
    this._moveToSelected = this._moveToSelected.bind(this);
    this.autoDispose(this.columnFilter.min.addListener(() => this._setRange()));
    this.autoDispose(this.columnFilter.max.addListener(() => this._setRange()));
    this.autoDispose(this._opts.selectedBoundObs.addListener(this._moveToSelected));
  }

  public get columnFilter() { return this._opts.columnFilter; }
  public get selectedBoundObs() { return this._opts.selectedBoundObs; }

  public buildDom() {
    return this._useJalali() ? this._buildJalaliDom() : this._buildGregorianDom();
  }

  // ---------------------------------------------------------------------
  // Jalali: our own month calendar, drawn in the panel rather than popped up
  // ---------------------------------------------------------------------

  private _useJalali(): boolean {
    return shouldUseJalali(null);
  }

  private _buildJalaliDom() {
    const bounds = observable<JalaliBounds>(this._jalaliBounds());
    // The filter's bounds are knockout observables; mirror them into one grainjs one so the
    // calendar redraws the range when either end changes.
    this.autoDispose(this.columnFilter.min.addListener(() => bounds.set(this._jalaliBounds())));
    this.autoDispose(this.columnFilter.max.addListener(() => bounds.set(this._jalaliBounds())));

    const start = this._boundDate(this.selectedBoundObs.get()) || jalaliToday();
    this._jalali = this.autoDispose(new JalaliCalendar({
      bounds,
      initial: start,
      onPick: (date: JalaliDate) => this._pickJalali(date),
    }));

    return cssContainer(
      cssLinkRow(
        cssLink(
          "← List view",
          dom.on("click", () => this._opts.selectedBoundObs.set(null)),
        ),
        cssLink(
          "Today",
          dom.on("click", () => {
            const today = jalaliToday();
            this._jalali?.showMonth(today);
            this._pickJalali(today);
          }),
        ),
        testId("calendar-links"),
      ),
      cssDatepickerContainer(this._jalali.getDom()),
    );
  }

  // Which bound the pick sets: the end the user opened the calendar on.
  private _pickJalali(date: JalaliDate) {
    const seconds = jalaliToUtcSeconds(date.jy, date.jm, date.jd);
    const { min, max } = this.columnFilter;
    if (this.selectedBoundObs.get() === "min") {
      min.set(this._updateBoundValue(min.get(), seconds));
      if (this.columnFilter.getBoundsValue("max") < seconds) {
        max.set(this._updateBoundValue(max.get(), seconds));
      }
    } else {
      max.set(this._updateBoundValue(max.get(), seconds));
      if (this.columnFilter.getBoundsValue("min") > seconds) {
        min.set(this._updateBoundValue(min.get(), seconds));
      }
    }
  }

  // The filter's two bounds as Jalali days, for marking the ends of the range.
  private _jalaliBounds(): JalaliBounds {
    return {
      min: this._boundDate("min"),
      max: this._boundDate("max"),
    };
  }

  private _boundDate(bound: "min" | "max" | null): JalaliDate | null {
    if (bound === null) { return null; }
    const value = this.columnFilter.getBoundsValue(bound);
    if (!isFinite(value)) { return null; }
    return unixDaysToJalali(Math.floor(value / 86400));
  }

  // ---------------------------------------------------------------------
  // Gregorian: the upstream bootstrap-datepicker calendar
  // ---------------------------------------------------------------------

  private _buildGregorianDom() {
    setTimeout(() => this._moveToSelected(), 0);
    return cssContainer(
      cssLinkRow(
        cssLink(
          "← List view",
          dom.on("click", () => this._opts.selectedBoundObs.set(null)),
        ),
        cssLink(
          "Today",
          dom.on("click", () => {
            this._$el.datepicker("update", this._getCurrentTime());
            this._cleanup();
          }),
        ),
        testId("calendar-links"),
      ),
      cssDatepickerContainer(
        (el) => {
          const $el = this._$el = $(el) as any;
          $el.datepicker({
            defaultViewDate: this._getCurrentTime(),
            todayHighlight: true,
          });
          $el[0].querySelector(".datepicker");
          this._setRange();
          $el.on("changeDate", () => this._onChangeDate());

          // Schedules cleanups after users navigations (ie: navigating to next/prev month).
          $el.on("changeMonth", () => setTimeout(() => this._cleanup(), 0));
          $el.on("changeYear", () => setTimeout(() => this._cleanup(), 0));
          $el.on("changeDecade", () => setTimeout(() => this._cleanup(), 0));
          $el.on("changeCentury", () => setTimeout(() => this._cleanup(), 0));
        },
      ),
    );
  }

  private _setRange() {
    if (this._jalali) { return; }
    this._$el.datepicker("setRange", this._getRange());
    this._moveToSelected();
  }

  // Move calendar to the selected bound's current date.
  private _moveToSelected() {
    if (this._jalali) {
      // Keep the Jalali calendar on the month of the bound the user is editing.
      const date = this._boundDate(this.selectedBoundObs.get());
      if (date) { this._jalali.showMonth(date); }
      return;
    }
    const minMax = this._opts.selectedBoundObs.get();
    let dateValue = this._getCurrentTime();

    if (minMax !== null) {
      const value = this.columnFilter.getBoundsValue(minMax);
      if (isFinite(value)) {
        dateValue = new Date(value * 1000);
      }
    }

    this._$el.datepicker("update", dateValue);
    this._cleanup();
  }

  private _getCurrentTime(): Date {
    return getCurrentTime().toDate();
  }

  private _onChangeDate() {
    const d = this._$el.datepicker("getUTCDate").valueOf() / 1000;
    const { min, max } = this.columnFilter;
    // Check the the min bounds is before max bounds. If not update the other bounds to the same
    // value.
    // TODO: also perform this check when users pick relative dates from popup
    if (this.selectedBoundObs.get() === "min") {
      min.set(this._updateBoundValue(min.get(), d));
      if (this.columnFilter.getBoundsValue("max") < d) {
        max.set(this._updateBoundValue(max.get(), d));
      }
    } else {
      max.set(this._updateBoundValue(max.get(), d));
      if (this.columnFilter.getBoundsValue("min") > d) {
        min.set(this._updateBoundValue(min.get(), d));
      }
    }
    this._cleanup();
  }

  private _getRange() {
    const min = this.columnFilter.getBoundsValue("min");
    const max = this.columnFilter.getBoundsValue("max");
    const toDate = (val: number) => {
      const m = moment.utc(val * 1000);
      return new Date(Date.UTC(m.year(), m.month(), m.date()));
    };
    if (!isFinite(min) && !isFinite(max)) {
      return [];
    }
    if (!isFinite(min)) {
      return [{ valueOf: () => -Infinity }, toDate(max)];
    }
    if (!isFinite(max)) {
      return [toDate(min), { valueOf: () => +Infinity }];
    }
    return [toDate(min), toDate(max)];
  }

  // Update val with date. Returns the new updated value. Useful to update bounds' value after users
  // have picked new value from calendar.
  private _updateBoundValue(val: IRelativeDateSpec | number | undefined, date: number) {
    return isRelativeBound(val) ? updateRelativeDate(val, date) : date;
  }

  // Removes the `.active` class from date elements in the datepicker. The active dates background
  // takes precedence over other backgrounds which are more important to us, such as range's bounds
  // and current day.
  private _cleanup() {
    if (this._jalali) { return; }
    const elements = this._$el.get()[0].querySelectorAll(".active");
    for (const el of elements) {
      el.classList.remove("active");
    }
  }
}

const cssContainer = styled("div", `
  padding: 16px 16px;
`);

const cssLink = textButton;

const cssLinkRow = styled("div", `
  display: flex;
  justify-content: space-between;
`);

const cssDatepickerContainer = styled("div", `
  padding-top: 16px;
`);
