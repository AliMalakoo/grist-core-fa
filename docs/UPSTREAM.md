# نقاط اتصال لایهٔ فارسی به grist-core

هر فایل این مخزن یا **جدید** است (به‌تنهایی اضافه می‌شود، هیچ رفتار upstream را عوض نمی‌کند) یا روی
فایل موجود upstream یک **hook** کوچک دارد. هشت فایل، کامل جدیدند:

```
app/common/jalali.ts                  app/common/LanguageDirection.ts
app/client/ui/JalaliDatePicker.ts     app/client/ui/Rtl.css
app/client/lib/popupClamp.ts          sandbox/grist/functions/jalali.py
test/common/jalali.ts                 test/client/ui/GridViewMenusDateHelpers.ts
```

بقیه (۲۵ فایل) دست‌خورده‌اند و hookهایشان در زیر آمده — این تنها چیزی است که باید بعد از هر
update بازبینی شود. برای پیداکردن هر hook در نسخهٔ جدید به نام نماد grep کنید نه شمارهٔ خط:

```bash
cd work/grist-core
grep -rn "jalali\|Jalali\|languageDir\|grist-rtl" app/common/ValueFormatter.ts app/client/models/DocModel.ts \
  app/client/lib/localization.ts app/server/lib/sendAppPage.ts app/common/parseDate.ts
# hookهای جدیدتر (تقویمِ با ساعت، دستیار تاریخ، پاپ‌آپ، CSS):
grep -rn "hasTimeColumns\|withTimeOfDay\|secondsSinceMidnight" app/client/components/Calendar*.ts
grep -rn "JALALI_FORMULAS\|readsJalali" app/client/ui/GridViewMenusDateHelpers.ts
grep -rn "clampPopupWhileAttached\|attachPopupAtAnchor" app/client/ui2018/ColorSelect.ts app/client/widgets/DateEditor.ts
grep -rn "loadCssFirstAvailable" app/client/lib/imports.js buildtools/build.sh
```

## ۱. `app/common/ValueFormatter.ts` — نمایش

hook: در `DateFormatter`، `shouldUseJalali(widgetOpts.jalali, docSettings.locale)` تعیین می‌کند و
`formatJalaliMoment` قبل از moment اجرا می‌شود. interface محلی `JalaliDateFormatOptions` فقط
`jalali?: boolean` را به `DateFormatOptions` اضافه می‌کند.

> **Rationale:** مقدار ذخیره‌شده دست نمی‌خورد؛ فقط رشتهٔ خروجی جلالی می‌شود، برای اینکه export،
> filter و sort همان دادهٔ میلادیِ همه‌جا-قابل-فهم بمانند.
>
> **Check:** با `jalali` خاموش، خروجی `DateFormatter` باید بایت‌به‌بایت مثل قبل باشد
> (`mocha _build/test/common/ValueFormatter.js`).

## ۲. `app/client/models/DocModel.ts` — locale سند

hook: `setJalaliDocLocale(docLocale())` هنگام load و در یک `subscribe` روی تغییر locale.

> **Rationale:** کد مشترک (formatterها) نباید به مدل کلاینت وابسته شود؛ تابع یک setter جهانی است.
>
> **Check:** اگر upstream `docSettings.locale` را جابه‌جا کند، subscribe باید جابه‌جایی را ببیند و
> سند همچنان جلالی بماند.

## ۳. `app/client/lib/localization.ts` — زبان UI

hook: در `applyLanguageToDocument` مقدار `languageDir(lng)` روی `dir` و کلاس `grist-rtl`، و
`data-calendar="jalali|gregorian"` روی `<html>`؛ `setJalaliUiLangOverride(lng)` هم همین‌جا.

> **Rationale:** `<html dir/lang>` تنها جایی است که CSS، کد مشترک و صفحه‌های استاتیک همه به آن
> دسترسی دارند. override لازم است چون attribute جدید هنوز نوشته نشده وقتی formatterها اجرا می‌شوند.
>
> **Check:** با زبان عبری/عربی باید `dir="rtl"` و `data-calendar="gregorian"` بیاید (تقویم جلالی
> نه)، با `fa` هر دو.

## ۴. `app/server/lib/sendAppPage.ts` — همان attr سمت سرور

hook: تابع exported `getLanguageAttributes(req, config)` (خط ~۲۷۵ در فایل ما) که `lang`, `dir`,
`data-calendar` را می‌سازد و در `static/app.html` با `<%~ languageAttributes %>` تزریق می‌شود.

> **Rationale:** قبل از رسیدن JS کلاینت باید `dir` درست روی `<html>` نشسته باشد تا یک frame با
> چیدمان LTR flashed نشود. تابع export شده تا تست مستقیم شود.
>
> **Check:** `mocha _build/test/server/lib/sendAppPage.js` (۶ حالت en/fa/iw/ar/de + fallback). اگر
> upstream امضای `getActiveLocale` را عوض کرد، `getLanguageAttributes` تنها نقطهٔ نیازمند ویرایش
> است و باید همان ۶ حالت را دوباره دید.
>
> **Known upstream gap:** `app/server/lib/index.js:226` صفحهٔ index را بر اساس
> `gristConfig.singlePage` انتخاب می‌کند و `static/form.html`، `error.html`،
> `custom-widget.html`، `apiconsole.html` هنوز `<html>` بدون attr دارند. برای فرم‌های لاگین/اشتراک
> این یعنی LTR؛ اصلاحش یک patch جداست، نه بخشی از این لایه.

## ۵. `app/common/parseDate.ts` — ورودی

hook: `ParseOptions.jalali?: boolean` و تابع `fromJalali()` که در ابتدای مسیر parse کوتاه‌کرد
(«hand-off») می‌کند؛ `dateFormatOptions()` و `timeFormatOptions()` هم export شده‌اند تا
`jalali.ts` همان فهرست را به‌جا استفاده کند.

> **Rationale:** ورودی جلالی به میلادیِ همان‌روز تبدیل می‌شود و بعد به parser معمولی سپرده می‌شود؛
> پس هیچ قاعدهٔ parsing موجودی تغییر نمی‌کند و رفتار برای بقیهٔ زبان‌ها دقیقاً قبلی است.
>
> **Check:** اگر upstream به `dateFormatOptions` شکلی با فاصلهٔ متفاوت اضافه کرد، `splitDateFormat`
> و الگوی regex در `jalali.ts` باید همان را قبول کند. تست: `mocha _build/test/common/parseDate.js`.
>
> **Rationale (exportها):** این دو تابع `export` شده‌اند و این تنها تغییر امضای یک فایل upstream
> است. اگر upstream آن‌ها را جابه‌جا یا حذف کرد، `jalali.ts` باید فرمت‌ها را در خود کپی کند.
>
> **Limitation (آگاهانه):** `parseDateStrict()` — که مسیر paste و `parseDateTime()` از آن رد می‌شوند
> — پرچم `jalali` نمی‌گیرد و فقط به locale سند نگاه می‌کند؛ یعنی در سند انگلیسی، ستونی با تیک
> «تقویم جلالی» هنگام paste رشتهٔ جلالی را میلادی می‌خواند. تایپ دستی در سلول (`parseDate`) پرچم
> ستون را رعایت می‌کند.
>
> **Time-of-day:** `jalaliDateStringToGregorian()` زمان انتهایی رشته را در خروجی نگه می‌دارد
> ("1405-09-06 14:30" → "2026-11-27 14:30")، دقیقاً مثل ورودی میلادی. اگر افتد، `parseDateStrict`
> همان رشتهٔ date-only را می‌پسندد و `parseDateTime` هرگز نوبتش را نمی‌بیند — زمان بی‌صدا دور
> ریخته می‌شود. علائم bidi (LRM/RLM/RLE…) هم پاک می‌شوند، وگرنه یک کپی از چت زمان را گم می‌کند.
> تست: «should hand a time typed with the date on to the ordinary parser».

## ۶. `app/common/WidgetOptions.ts` + `app/client/widgets/UserType.ts` — گزینهٔ ویجت

hook: `jalali?: boolean` در `WidgetOptions`؛ `jalali: null` در `options` هر دو ویجت `Date` و
`DateTime` (`UserType.ts` خطوط ~۱۶۹ و ~۱۸۹).

> **Rationale:** هر option جدید **باید** در `UserType.ts` اعلام شود، وگرنه `ViewFieldConfig.disabled()`
> کنترلش را برای همیشه غیرفعال می‌سازد. مقدار `null` یعنی «پیش‌فرضِ سند».
>
> **Check:** تیک «تقویم جلالی» در پنل پیکربندی باید clickable باشد؛ ذخیرهٔ `false` هم باید
> بنویسد (نه `null`)، چون `modelUtil.setSaveValue` روی مقدار برابر no-op است.

## ۷. `app/client/widgets/DateTextBox.js` + `DateEditor.ts` + `DateTimeEditor.ts` — ویرایشگر

hook: سلول `DateTextBox` یک `buildJalaliConfigDom()` با `kf.checkbox(this.jalaliToggle, ...)` اضافه
می‌کند (کلاس‌های `jjp-toggle-label/hint` در `Rtl.css`); `DateEditor` در مسیر bootstrap-datepicker
دست‌نخورده مانده و `this.jalali` را به `DateTimeEditor` پاس می‌دهد؛ وقتی جلالی روشن است
`JalaliDatePicker` جای datepicker را می‌گیرد (`_attachJalaliPicker`).

> **Rationale:** `kf.toggle` در `app/client/lib/koForm.js` وجود ندارد (checkbox در خط ~۲۰۳)؛ برای
> همین `kf.checkbox`. مسیر bootstrap فقط **دکمهٔ جلالی** را پنهان می‌کند، خود widget را نه — تا اگر
> `shouldUseJalali` false شد همان رفتار قبلی برگردد.
>
> **Check:** `mocha _build/test/client/widgets/DateEditor.js` و `DateParser.js` باید سبز بماند. اگر
> upstream `dateOptions` را عوض کرد، `jalaliFormatOptions()` در `jalali.ts` تنها جایی است که
> مپینگ `monthNames/weekdayNames` را نگه می‌دارد.

## ۸. `app/client/components/CalendarWrapper.ts` — Month/Year view و شبکهٔ ساعت

hook: در `getFullOptions()` — `weekStart: "sat"` (MomentJS شمارهٔ روز هفته را می‌گیرد)،
`getTitleLocale()` که برای فارسی `fa` برمی‌گرداند (با `-u-ca-gregory` پین‌شده تا شمارهٔ روزها
میلادی بماند)، و `week: {hourStart: 0, hourEnd: 24}`. به‌علاوهٔ `scrollToOpeningHour()` که
`OPENING_HOUR = 7` را روی کانتینر اسکرولِ شبکهٔ ساعت می‌نشاند
(`_findHourScrollArea()` همان سلکتوری را پیدا می‌کند که خودِ TUI در `scrollToNow` استفاده می‌کند:
`.toastui-calendar-panel.toastui-calendar-time`) و `_scrollToOpeningHour()` که آن را با چند
`setTimeout` پشتِ رندرِ Preact و پشتِ اسکرولِ خودکارِ TUI تکرار می‌کند. در
`getCalendarColumns()` دو slot اختیاری و strict از نوع `Time` اضافه شده: `startTime` و `endTime`.

> **Rationale:** Intl برای `fa` تقویم جلالی را در Month view هم تحمیل می‌کند؛ اینجا همان locale را
> نگه می‌داریم و شروع هفته را صحیح می‌کنیم. شمارهٔ روز جلالی در سلول‌ها **نشان داده نمی‌شود** —
> این یک مرز آگاهانه است، نه فراموشی.
>
> شبکهٔ ساعت همیشه هست (تابع `setAllDayOnly` که روز/هفته را به فهرستِ تمام‌روزه خلاصه می‌کرد
> **حذف شده**): رویدادِ بدون ساعت در نوارِ تمام‌روزه می‌نشیند و ساعت‌ها برای خواندن و برای
> کشیدنِ رویدادِ تازه باقی می‌مانند. TUI API برای «اسکرول به ساعتِ دلخواه» ندارد (`scrollToNow`
> فقط زمانِ اکنون را وسط می‌گذارد)، پس جای اسکرول دستی تنظیم می‌شود؛ اسکرولِ نرمِ خودِ TUI با یک
> اسکرولِ آنی لغو می‌شود، به همین دلیل چند بار پشتِ هم انجام می‌شود.
>
> **Check:** `mocha _build/test/client/components/CalendarSection.js`. اگر upstream
> `getCalendarColumns()` یا `Perspective` را عوض کرد، دو slot `Time` و `scrollToOpeningHour`
> تنها نقطه‌های ما هستند. اگر TUI کلاسِ پنلِ ساعت را عوض کرد، `_findHourScrollArea` باید فهرستِ
> نامزد‌هایش را به‌روز کند (بدون مرورگر قابل دیدن نیست: `grep -o "toastui-calendar-panel[^ ]*"
> node_modules/@toast-ui/calendar/dist/toastui-calendar.min.css`).

## ۹. `assets/locales/fa.{client,server}.json` + `en.client.json` — ترجمه

`fa.*.json` **ساختهٔ ما نیستند**: grist-core آن‌ها را از Weblate می‌گیرد. کاری که ما می‌کنیم
پرکردن/درست‌کردن همان کلیدهاست — `fa.client.json` ۱۹۵ گروه و ۱۴۷۱ کلید، `fa.server.json` ۱۳ کلید،
و نام کلیدها بایت‌به‌بایت مثل `en` است (فاصله‌های انتهایی و `{{- x }}` معنا دارند).

یک استثنا: `en.client.json` هم دست‌خورده است، چون رشته‌های **جدیدِ خودمان** (پنجرهٔ پیکربندی
تقویم، slotهای `Start Time`/`End Time`) هیچ‌جا در upstream وجود ندارند و i18next بدون کلیدِ `en`
خودِ رشته را برمی‌گرداند — پس کلید در هر دو فهرست نوشته می‌شود (۱۱ کلید در `en`، ۱۳ در `fa`).
کلیدهای plural با پسوندهای `_one`/`_other` ذخیره می‌شوند (`"+{{count}} more_one"`)؛ در کد فقط
`"+{{count}} more"` نوشته می‌شود.

> **Rationale:** اگر کلیدی را که upstream می‌فرستد عوضی بنویسیم، `sanitize_translations.js` رد
> می‌کند یا UI آن رشته را انگلیسی نشان می‌دهد؛ پس فهرست کلیدها از upstream می‌آید نه از ما.
>
> **Check:** `node buildtools/sanitize_translations.js` باید rc=0 بدهد، و اگر نسخهٔ جدید کلید تازه‌ای
> به `en.client.json` اضافه کرد، `fa.client.json` باید همان کلید را (ترجمه‌نشده) بگیرد — اسنیپت
> پایین همین صفحه آن را می‌شمارد. برای رشته‌های جدیدِ خودمان، هر `t()` تازه باید هم‌زمان در
> `en.client.json` و `fa.client.json` بنشیند وگرنه UI فارسی همان رشته را انگلیسی نشان می‌دهد. `test/server/lib/sendAppPage.ts` هم افزوده شده تا
> `lang`/`dir`/`data-calendar` سمت سرور بدون مرورگر آزمایش شود.

## ۱۰. `CalendarSource.ts` + `CalendarView.ts` + `CalendarConfigModal.ts` — ساعتِ رویداد

hook: `CalendarDates` دو فیلد اختیاری `startTime`/`endTime` (ثانیه از نیمه‌شب، یعنی مقدار ستون
`Time`) می‌گیرد و `EventContext` یک `hasTimeColumns`. در `EventRange` تابع `withTimeOfDay()` آن
دو را روی ستون تاریخِ **date-only** می‌نشاند (ستون `DateTime` ساعتِ خودش را دارد و دست نمی‌خورد)،
`endTime` بدون `endDate` یعنی پایانِ همان روز، و `isAllDay` فقط وقتی اجباری می‌شود که هر دو ستون
date-only باشند **و** هیچ ستون `Time` نگاشت نشده باشد. `secondsSinceMidnight()` هم export شده تا
`_upsert()` در `CalendarView.ts` هنگام drag/resize ساعتِ تازه را فقط در ستون `Time` بنویسد
(`splitTime()`: وقتی ستونِ تاریخ `DateTime` است، هیچ چیز در ستون `Time` نوشته نمی‌شود).
`CalendarConfigModal.ts` کاملاً بازنویسی شده: دو حالت «فقط تاریخ» / «تاریخ + زمان»
(`buttonSelect`، همیشه فعال)، slotهای `start`, `startTime`, `end`, `endTime`, `title`, `grouping`
و یک خطای درون‌خطی وقتی آغاز و پایان هم‌نوع نیستند.

> **Rationale:** ویجت تقویمِ بالادستی فقط پنج slot دارد (`startDate`, `endDate`, `isAllDay`,
> `title`, `type`) و هیچ راهی برای ساعتِ روز نمی‌دهد؛ دو حالتِ خواسته‌شده («تاریخ» و
> «تاریخ + زمان») بدون این فیلدها ممکن نیست. `DateTime` برای ستونِ تازه‌ساخت و `Time` کنارِ ستونِ
> `Date` موجود — هر دو راه به یک `EventRange` می‌رسند، پس دادهٔ ذخیره‌شده همان timestamp میلادی
> upstream می‌ماند و نگاشت هم در همان `customDef.columnsMapping` (colRef) نوشته می‌شود که
> پنلِ سمت راست می‌نویسد. `numToSeconds()` مقدارِ ۰ را «خالی» می‌خواند، مثل `numToDate()` —
> وگرنه هر سلولِ خالی به نیمه‌شب میخکوب می‌شد.
>
> **Check:** `mocha _build/test/client/components/CalendarSection.js` و
> `test/nbrowser/CalendarView.ts` (که در این بسته اجرا نشد — مرورگر لازم دارد). اگر upstream
> `EventRange`/`ReadDates` را عوض کرد، سه نقطه را ببینید: `withTimeOfDay`، شرطِ `isAllDay`، و
> `splitTime` در `_upsert`. testIdهای پنجره: `test-calendar-setup-{mode,start,start-time,end,
> end-time,title,grouping,error}`.

## ۱۱. `GridViewMenusDateHelpers.ts` + `sandbox/grist/functions/jalali.py` — دستیار تاریخ جلالی

hook: در منوی «Date helpers…» دو جدول کنارِ `FORMULAS` نشسته‌اند — `JALALI_FORMULAS` و
`JALALI_EXAMPLES` (هر دو export شده برای تست) — و هر item به‌جای مقدارِ فرمول، **کلیدِ** آن را
در `FORMULAS` نگه می‌دارد (`formula: "YEAR"`). `formulaOf()`/`exampleOf()` با
`readsJalali(col)` (یعنی `shouldUseJalali(col.widgetOptionsJson.peek()?.jalali)`) انتخاب می‌کنند
کدام مجموعه برای این ستون درست است. سمت پایتون، `functions/jalali.py` نوزده تابع `J*` می‌دهد و در
`functions/__init__.py` با `from .jalali import *` به `usercode.py` می‌رسد؛ جدول‌های نامِ ماه و روز
(`_MONTHS`, `_WEEKDAYS`) با `_` شروع می‌شوند تا به‌عنوان تابعِ فرمول export نشوند.

> **Rationale:** الگوریتمِ تبدیل، همان ۳۳-سالهٔ `jalaali-js` است که `app/common/jalali.ts` دارد،
> پس سلولِ نمایش‌داده‌شده و همان سلولِ گرفته‌شده توسط فرمول هیچ‌وقت از هم جدا نمی‌افتند (روی
> ۷۰٬۰۰۰ روز از ۱۹۰۰ بایت‌به‌بایت مقایسه شده). helpers فقط جایی جلالی می‌شوند که واقعاً فرق
> می‌کند: روز، ساعت و دقیقه در هر دو تقویم یکی‌اند، پس `START_OF_DAY`, `END_OF_DAY`,
> `START_OF_HOUR`, `END_OF_HOUR`, `HOUR_24`, `MINUTE`, `DAYS_UNTIL`, `DAYS_SINCE` و `FULL_DATE`
> همان فرمول میلادی را نگه می‌دارند و فقط **پیش‌نمایششان** جلالی نوشته می‌شود. رقم‌ها در خروجیِ
> فرمول ASCII می‌مانند (داده قابل sort/کپی است)؛ رقم فارسی کارِ لایهٔ نمایش است.
>
> **پنج باگِ upstream در همین منو درست شد** (همه با یک سندِ واقعی و از راه API سنجیده شدند، نه فقط
> با چشم): `END_OF_DAY` تابع `DATETIME()` را صدا می‌زد که سندباکس اصلاً تعریفش نمی‌کند → `NameError`
> در هر ستونی که منو می‌ساخت. `START_OF_HOUR` و `END_OF_HOUR` از `$Column.replace(...)` استفاده
> می‌کردند و مقدارِ ستونِ `Date` یک `datetime.date` است (نه `datetime`) → `TypeError`. و
> `WEEK_DEFAULT`/`WEEK_SORTABLE` مستقیم `WEEKNUM($Column)` را صدا می‌زدند که `datetime` قبول
> نمی‌کند → `TypeError` روی ستونِ `DateTime`.
>
> شکلِ اصلاح: `DTIME($Column).replace(...)` برای سه تای ساعتی و `WEEKNUM(DTIME($Column).date())`
> برای دو تای هفتگی. `DTIME` تابعِ خودِ upstream است و هر دو نوع را می‌گیرد و **منطقهٔ زمانی سند را
> نگه می‌دارد** — `datetime.datetime.combine()` هم کار می‌کرد ولی datetime بی‌timezone می‌ساخت، یعنی
> «پایان روز» به UTC تفسیر می‌شد و در سندی با منطقهٔ زمانی دیگر چند ساعت جابه‌جا می‌شد (سنجیده شد:
> ۲۳:۵۹:۵۹ UTC به‌جای ۲۳:۵۹:۵۹ محلی). برای ستونِ `DateTime` خروجیِ `DTIME` بایت‌به‌بایت همان
> خروجیِ قبلی است؛ فقط ستونِ `Date` از خطا به مقدار درست می‌رسد.
>
> **Check:** `python -m unittest test_functions` در `sandbox/grist` (doctests جلالی: ۵۱ مثال) و
> `mocha _build/test/client/ui/GridViewMenusDateHelpers.js` (۱۱ آزمون: مقدارِ هر پیش‌نمایش، و اینکه
> هر `J*` که فرمول‌ها صدا می‌کنند در `jalali.py` تعریف شده).
>
> سنجشِ سرتاسری روی سرورِ زنده (کاری که باگ‌های بالا را پیدا کرد): یک سند از راه
> `POST /api/docs` بسازید، برای **هر** کلیدِ `FORMULAS` و `JALALI_FORMULAS` یک ستون فرمول از نوع
> `Any` با `{"fields": {"isFormula": true, "formula": ...}}` اضافه کنید (`$Column` را به نامِ ستونِ
> منبع عوض کنید) و این کار را دو بار انجام دهید: یک بار با ستونِ منبع از نوع `Date` و یک بار
> `DateTime`. مقدارِ خطا به‌شکل `["E", "TypeError"]` در `GET .../tables/T/data` برمی‌گردد، پس یک
> حلقه روی آن همهٔ ۶۹ فرمول را یک‌جا می‌سنجد. نکته‌های API که وقت می‌گیرند: ستون‌ها باید داخل
> `fields` باشند (وگرنه همه Text و بدون فرمول ساخته می‌شوند)، رکورد با
> `{"records": [{"fields": {...}}]}` نوشته می‌شود، و cookie نشستِ curl با `#HttpOnly_` شروع می‌شود
> که `http.cookiejar` پایتون آن را نادیده می‌گیرد. `test/nbrowser/
> GridViewNewColumnMenuDateHelpers.ts` رشتهٔ **میلادی** فرمول‌ها را assert می‌کند و چون سندِ آن
> تست انگلیسی است دست‌نخورده می‌ماند؛ اگر روزی سندِ تست فارسی شود، انتظارها باید جلالی شوند.

## ۱۲. `popupClamp.ts` + `ColorSelect.ts` + `DateEditor.ts` — پاپ‌آپ داخل پنجره

hook: `clampPopupWhileAttached()` به‌عنوان یک arg در `buildColorPicker` (با `anchor` تازه در
`ColorPickerOptions`)، و `attachPopupAtAnchor()` در `DateEditor._attachJalaliPicker()` که تقویمِ
جلالی را به `document.body` می‌بندد و با `domDispose()` می‌بنددش (نه `remove()`، چون listenerها
روی disposalِ خودِ عنصر نشسته‌اند).

> **Rationale:** Popper 1.x با `scrollLeft`/`offsetLeft` اندازه می‌گیرد و اینها در RTL هم‌معنیِ
> LTR نیستند؛ گاردِ سرریزِ popweasel در رابط فارسی پالتِ رنگ را بیرونِ پنجره می‌برد و کاربر مجبور
> می‌شد پنل را عریض کند یا صفحه را افقی اسکرول کند (`Rtl.css` ادعا می‌کرد Popper از `dir` پیروی
> می‌کند، که نمی‌کند: در popper.js@1.16.1 هیچ ارجاعی به rtl نیست). تقویمِ سلول هم که فرزندِ یک
> پنلِ اسکرول‌شونده است، نزدیکِ لبهٔ پایین بریده می‌شود و از **داخل** آن پنل هیچ جابه‌جایی
> نجاتش نمی‌دهد — پس `position: fixed` نسبت به مستطیلِ خودِ سلول، بیرون از هر clipping ancestor.
> اصلاح به‌صورت `transform` نوشته می‌شود چون Popper (با `gpuAcceleration: false` گریست) `top`/`left`
> می‌نویسد و دعوا روی یک property پیش نمی‌آید.
>
> **Check:** بدون مرورگر خودکار قابل سنجش نیست؛ `test/nbrowser/*` باید پالتِ رنگِ ستونِ Choice و
> تقویمِ یک سلولِ نزدیکِ لبهٔ پایین را باز کند و ببیند هر دو کامل داخل viewport هستند.

## ۱۳. `imports.js` + `buildtools/build.sh` + `.gitignore` — CSS کاتکس و تقویم

hook: `loadCss()` لینکِ شکست‌خورده را از DOM برمی‌دارد (وگرنه تلاشِ بعدی همان لینکِ مرده را با
`data-grist-css` پیدا می‌کرد و «موفق» گزارش می‌داد)، و `loadCssFirstAvailable([...names])` فهرستی
از نام‌ها را به ترتیب امتحان می‌کند و **هرگز reject نمی‌کند** — فقط `console.warn`.
`loadMarkedKatex` و `loadToastUICalendar` از آن استفاده می‌کنند. سمت build،
`buildtools/build.sh` انتهای کار کپیِ واقعی می‌نویسد:
`static/katex-dist/{katex.min.css,fonts/*.woff2}` (۳۲۸ کیلوبایت) و
`static/toastui-calendar-dist.min.css`؛ `.gitignore` هم همین دو را نادیده می‌گیرد.

> **Rationale:** `static/katex` و `static/toastui-calendar.min.css` در مخزن symlink به
> `node_modules` هستند. درختی که این linkها را نگه نمی‌دارد (ZIP، کپیِ بدون `-P`، یا ایمیجی که
> ماژول‌هایش prune شده) هیچ چیزی برای serve کردن آنجا ندارد و یک فایلِ **ظاهری** باعث
> «Unexpected error / Failed to load katex/katex.min.css» روی هر ذخیرهٔ توضیحِ سلول می‌شد.
> فرمول بدون CSS هم رندر می‌شود (با فونتِ معمولی)، پس شکستِ آن نباید promise را رد کند.
> فقط چیزی کپی می‌شود که مرورگر واقعاً می‌گیرد: CSS فشرده و فونت‌های woff2.
>
> **Check:** بعد از `yarn run build` باید `static/katex-dist/katex.min.css` و
> `static/toastui-calendar-dist.min.css` وجود داشته باشند، و
> `curl -sI localhost:8484/katex-dist/katex.min.css` باید ۲۰۰ بدهد (`static/` بدون prefix مسیر
> serve می‌شود، در `FlexServer.addStaticRoutes`).

## قبل از هر انتشار، این فهرست را ببینید

```bash
cd work/grist-core
node buildtools/sanitize_translations.js                       # rc=0
node buildtools/write_static_locales.js assets/locales ext/assets/locales
yarn run build                                                 # tsc + webpack + کپی CSS
yarn run test:common                                           # ۸۰۵ passing
yarn run test:client                                           # ۲۵۱ passing (دستیار تاریخ جلالی)
yarn run lint
(cd sandbox/grist && PYTHONPATH=. python3 -m unittest test_functions)   # ۱۵۸ تست، doctests جلالی
test -f static/katex-dist/katex.min.css && test -f static/toastui-calendar-dist.min.css
grep -c 'html\[dir="rtl"\]' app/client/ui/Rtl.css            # ۱۱۰ قاعده؛ نباید صفر شود
grep -rn 'grid_view_data\|\.column_names' app/client/ui/Rtl.css | head -3   # هندسهٔ گرید آینه نشده
python3 - <<'PY'
import json
en=json.load(open('assets/locales/en.client.json')); fa=json.load(open('assets/locales/fa.client.json'))
new=[k for g in en for k in en[g] if g in fa and k not in fa[g]]
gone=[k for g in fa for k in fa[g] if g in en and k not in en[g]]
print('groups missing from fa:', len([g for g in en if g not in fa]))
print('keys to translate:', len(new), '| stale keys:', len(gone))
PY
```

`keys to translate` باید صفر باشد؛ اگر نبود، کلیدهای تازه را از `en.client.json` **عیناً** کپی کنید
(فاصله‌های انتهایی و `{{- x }}` معنا دارند) و بعد `sanitize_translations.js` را دوباره اجرا کنید.
