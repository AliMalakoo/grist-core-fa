# نقاط اتصال لایهٔ فارسی به grist-core

هر فایل این مخزن یا **جدید** است (به‌تنهایی اضافه می‌شود، هیچ رفتار upstream را عوض نمی‌کند) یا روی
فایل موجود upstream یک **hook** کوچک دارد. فهرست دقیق فایل‌ها در `patch/files.txt` است
(`added-files.txt` برای فایل‌های نو و `modified-files.txt` برای فایل‌های upstreamیِ دست‌خورده)؛
برای پیداکردن هر hook در نسخهٔ جدید به نام نماد grep کنید نه شمارهٔ خط:

```bash
cd work/grist-core
grep -rn "jalali\|Jalali\|languageDir\|grist-rtl\|rtlPlacement" app/common/ValueFormatter.ts app/client/models/DocModel.ts \
  app/client/lib/localization.ts app/server/lib/sendAppPage.ts app/common/parseDate.ts app/client/ui2018/menus.ts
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
>
> **نرمال‌سازی ورودی تایپ/پیست:** همهٔ مسیرهای ورودی — `parseDate`، `parseDateStrict`،
> `parseDateTime` و `standardizeTime` — اول از `normalizeTypedDateText()` رد می‌شوند: علائم bidi
> و BOM پاک می‌شوند و ارقام فارسی/عربی/تمام‌پهنا به لاتین نگاشت می‌شوند (`toLatinDigits`)،
> و `normalizeMeridiem()` نشان‌های «ق.ظ/ب.ظ» (با فاصلهٔ داخلیِ دلخواه) را به `AM`/`PM` تبدیل
> می‌کند. پس «۱۴۰۵/۰۹/۰۱ ۱۴:۳۰» و «1405/09/01 14:30» یکسان دیده می‌شوند. محدودیت آگاهانهٔ
> pre-existing: رشتهٔ ترکیبی date+time در حالت lenient (`parseDate` تک‌رشته‌ای) هنوز `null`
> برمی‌گرداند چون `PARSER_FORMATS` از این شکل بی‌بهره است؛ ویرایشگر DateTimeEditor زمان را جدا
> می‌فرستد و این مسیر را نمی‌بیند.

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

## ۸. نمای Calendar — دو موتور پشت `CalendarWidget`

`CalendarView.init()` با `shouldUseJalali()` بین دو موتور انتخاب می‌کند:

- **فارسی/جلالی** → `app/client/components/JalaliCalendar.ts`: یک engine سفارشی راست‌به‌چپ
  (grid خود Grist، بدون Toast UI). نمای ماه یک ماه شمسی واقعی است (۶ ردیفِ شنبه‌اول، شنبه در
  ستون راست و جمعه آخر ستون چپ)؛ ارقام و نام ماه‌ها فارسی (`آذر ۱۴۰۵`). نمای هفته و روز
  یک **شبکهٔ ساعتی واقعی** است: نوار ساعت (gutter) در سمت راست (RTL)، ۰۰:۰۰ بالای صفحه تا
  ۲۳:۰۰، ارقام فارسی (`HOUR_PX=48`)؛ پیش‌فرض ارقام .  رویدادهای زمان‌دار در همان ستون روز با
  جایگاه مطلق (top/height بر اساس دقیقه) و **لِین‌های کنار هم برای رویدادهای هم‌پوشان** (از لبهٔ
  سمت راست چیده می‌شوند؛ کلیک‌خور با `pointer-events` معمولی)؛ رویدادهای تمام‌روز در یک strip
  روی شبکه (حداکثر ۳ چیپ + «+N more» → پاپ‌اوور). ساخت رویداد با **درگ روی شبکهٔ هفته/روز**:
  روز از ستون و بازهٔ ساعت از سمت راست گرفته می‌شود (snap: ۱۵ دقیقه؛ از مرحلهٔ زودتر تا دیرتر،
  هر جهتی)؛ یک برچسب میانی (`۰۹:۰۰ تا ۱۰:۳۰`) بازه را نشان می‌دهد؛ Escape لغو می‌کند؛ کلیک
  معمولی بدون کشیدن رکوردی نمی‌سازد (دو-کلیک مسیر «۹ تا ۱۰» را نگه داشته است). اینترفیس همان
  `CalendarWidget` است؛ رندرکننده (`CalendarRenderer`) و `CalendarSource` هیچ چیزی از Toast UI
  نمی‌خواهند و چون دیگر چیزی پنهان نمی‌شود، `capsEventsPerDay()` همیشه `false` است. اگر جدول با
  ستون date-only نگاشت شده باشد (`allDayOnly`)، شبکهٔ ساعتی پنهان و strip تمام‌روزه تنها نمایش
  می‌شود.
- **بقیهٔ زبان‌ها** → `CalendarWrapper.ts` (Toast UI) بدون تغییر در رفتار: شنبه‌اول برای fa/ar
  از `getLocaleWeekStart()`، نام‌های روز و ارقام محلی در تایتل و هدرها (`_gridTemplates`)، و
  جهت toolbar در RTL با `margin-inline-start` و جابه‌جایی آیکون‌های prev/next در
  `CalendarView._buildDom`.

ذخیره‌سازی همچنان Gregorian/unix ثانیه‌ای است؛ تبدیل فقط در لایهٔ نمایش است. موتور جلالی
drag/resize ندارد؛ ساخت رویداد با دو-کلیک (ماه: تمام‌روزه، غیرماه: ۹ تا ۱۰ صبح) یا با کشیدن در
نمای هفته/روز، و ویرایش با Double-click روی خود رویداد (Record Card).

> **Rationale:** TUI نمی‌تواند ماتریس ماه شمسی را چاپ کند (هفته‌های یک ماه شمسی با هیچ ماه
> میلادی نمی‌خوانند)، برای همین grid را خودمان کشیدیم؛ اما داده و چرخهٔ نوشتن همان قبلی است.
>
> **Check:** در سند با `lang=fa` یک Calendar باز کنید؛ عنوان «آذر ۱۴۰۵»، شنبه ستون راست، جمعه
> ستون چپ. `tsc -b app/client` و build باید سبز بماند. تست nbrowser موجود
> (`test/nbrowser/CalendarView.ts`) فقط مسیر انگلیسی (TUI) را می‌پوشاند.

## ۹. `assets/locales/fa.{client,server}.json` + تست‌ها — ترجمه

این دو فایل **ساختهٔ ما نیستند**: grist-core آن‌ها را از Weblate می‌گیرد. کاری که ما می‌کنیم
پرکردن/درست‌کردن همان کلیدهاست — `fa.client.json` ۱۹۶ گروه و ۱۴۶۰ کلید (en: ۲۴۷ گروه و ۳۱۹۴
کلید)؛ `fa.server.json` ۱۳ کلید، هیچ کلید تازه‌ای اختراع نشده و نام کلیدها بایت‌به‌بایت مثل `en`
است (فاصله‌های انتهایی و `{{- x }}` معنا دارند).

**کلیدهای ترجمه‌نشده عمداً غایب‌اند.** حدود ۱۵۷۷ کلید (در ۵۲ گروه کامل، مثل `commandList`،
`AdminPanel`، `GristTooltips`) در `fa.client.json` نیستند؛ i18next آن‌ها را انگلیسی نشان
می‌دهد و Weblate آن‌ها را در صف ترجمه نگه می‌دارد. این فرایند درست است چون کلیدِ غایب یعنی
«هنوز ترجمه نشده» و جای آن در Weblate محفوظ است؛ اما یک نسخهٔ عیناً-کپی‌شدهٔ انگلیسی در فایل
«ترجمه‌شده» علامت می‌خورد و برای همیشه از صف ترجمه بیرون می‌رود. پس هرگز کلیدهای غایب را
از `en` کپی نکنید — فقط کلیدی که واقعاً فارسی‌اش نوشته شده را اضافه کنید.

> **Rationale:** اگر کلیدی را که upstream می‌فرستد عوضی بنویسیم، `sanitize_translations.js` رد
> می‌کند یا UI آن رشته را انگلیسی نشان می‌دهد؛ پس فهرست کلیدها از upstream می‌آید نه از ما.
>
> **Check:** `node buildtools/sanitize_translations.js` باید rc=0 بدهد. اگر نسخهٔ جدید upstream
> کلید تازه‌ای به `en.client.json` اضافه کرد، `fa.client.json` را **غایب** بگذارید (غیبت یعنی
> «هنوز ترجمه نشده» و در صف Weblate می‌ماند). اسنیپت پایین همین صفحه فقط شمارش می‌کند؛ انتظار
> فعلی: `keys to translate` ≈ ۱۵۷۷ (هیچ اقدامی لازم نیست) و `stale keys` = صفر.
> `test/server/lib/sendAppPage.ts` هم افزوده شده تا `lang`/`dir`/`data-calendar` سمت سرور
> بدون مرورگر آزمایش شود.

## ۱۰. منوها و پاپ‌آپ‌های شناور در RTL + حدس نوع ستون با ارقام فارسی

- `app/client/lib/rtlPlacement.ts` (جدید): popper v1 به `start/end` و `left/right` می‌چسبد و
  جهت را نمی‌فهمد؛ `rtlPlacement()` آن‌ها را آینه می‌کند (`bottom-start` → `bottom-end`)، و
  `rtlSetPopupToCreateDom`/`rtlSetPopupToFunc` همان آینه را یک‌بار روی گزینه‌ها اعمال می‌کنند.
- `app/client/ui2018/menus.ts`: `menu()`،`submenu` (از راست به چپ باز می‌شود)،`inputMenu` و
  `select()` همین آینه را یک‌بار می‌کنند؛ و `defaultMenuOptions` خود popweasel در اول ماژول
  یک‌بار آینه می‌شود تا select/autocompleteهایی که placement صریح نمی‌گیرند هم از راست باز شوند
  (با guard تا دوبار آینه نشود). استایل‌های منو به `inset-inline-*` تبدیل شد.
- بقیهٔ call siteها (`PageWidgetPicker`, `RenameDocModal`, `NotifyUI`, `TriggerFormulas`,
  `ColorSelect`, `ColumnTitle`, `searchDropdown`, `GridView`, `FormView`, `OnBoardingPopups`,
  `autocomplete`, `tooltips`) هم به همین مسیرهای یک‌بار-آینه منتقل شدند؛ `tooltips.ts` نمونه‌ای
  بود که دوبار آینه می‌شد و اصلاح شد.
- `app/common/ValueGuesser.ts`: در سند با locale فارسی، حدس «تاریخ/زمان» اول جلالی را می‌فهمد
  (`guessJalaliDateFormat` با اولویت قالب day-first/year-first؛ ارقام فارسی و bidi-mark قبل از
  حدس با momentify نرمال می‌شوند)، تست برابریِ formatter هم با ارقام لاتین مقایسه می‌کند.
  اعداد فارسی (`۱۲۳۴٫۵`) هم دیگر به‌خاطر نگاشت اصلاحی زودهنگام رد نمی‌شوند.
- `app/common/jalali.ts`: باگ «جداکنندهٔ بین تاریخ و زمان» در `formatJalaliMoment` رفع شد
  (مثلاً `۱۴۰۵/۰۹/۰۶ ۱۴:۳۰` قبلاً `۱۴۰۵/۰۹/۰۶۱۴:۳۰` رندر می‌شد)؛ تست‌ها در `test/common/jalali.ts`.
- `app/client/lib/koDomScrolly.js` (اصلاحِ فایل بالادستی): گزینهٔ `paddingLeft` به پهنه‌ٔ
  اسکرول افزوده شد؛ `GridView.ts` در چیدمان RTL این padding را به‌جای سمت راست به سمت چپ می‌دهد
  تا ستون آخر به لبهٔ جریان (`--gridview-header-height` انتهایی) برسد.
- کلیدهای جهت‌نما در RTL بومی‌سازی شدند (پیمایش با جهت دیداریِ صفحه):
  `Cursor.ts` (`cursorLeft`/`cursorRight` بر پایهٔ `hArrowSign()`)، overrideهای مشابه در
  `GridView.ts` (به‌همراه `scrollPaneLeft/Right` در لبهٔ جریان)، `_shiftSelect` و
  `_shiftSelectUntilFirstOrLastNonEmptyCell` (جهت `left`/`right` جابه‌جا می‌شود)،
  `Forms/FormView.ts` (`cursorLeft`/`cursorRight` به `nextField`/`prevField` نگاشت می‌شوند)،
  `ariaTabs.ts` (چرخهٔ تب‌ها)، `OnBoardingPopups.ts` (قدم‌های پرسش‌نما)، `TokenField.ts`
  (bindings پیش/پس)، `AttachmentsEditor.ts` (افقی)، `DetailView.ts` (آیکون‌های دکمهٔ قبل/بعد).
  کلیدهای Tab/Shift+Tab و Home/End (ترتیب خواندن) و کلیدهای عمودی تغییر نکردند.
- `Rtl.css`: آینه‌سازی ماسکِ ellipsis در markdown، فاصله‌گذاریِ شماره‌ٔ اعتبارسنجی و
  `mod-add-column`، حاشیهٔ `info_toggle_icon`، جهتِ `linked_dst::before` (◀) و یک بلوک
  `@media print` برای `.print-widget` (حاشیه و padding ردیف‌شمارها در چاپ RTL).
- **وضعیت:** کامپایل (`tsc --build`)، bundle توسعه‌ای و `test:common` سبز (۸۹۵ پاس)؛
  round-trip تازه→overlay→مقایسهٔ بایت به‌بایت تمیز است. اما **در مرورگر کلیک نشده** —
  منوها/پاپ‌آپ‌ها، گرید RTL و کلیدهای جدید باید دستی بررسی شوند. کلیدهای جهت‌نمای popweasel
  در زیر-منو عمداً هاردکد باقی ماندند (ArrowRight باز می‌کند / ArrowLeft می‌بندد)؛ در RTL
  بومی‌سازی نشدند چون grainjs به listenerهای هم‌عنصر `stopPropagation` نمی‌زند و مرتب‌سازی
  قابل‌اعتماد نیست؛ تا کردن صحیح آن به‌جای آینهٔ کامل، کلیدهای همانند LTR را نگه می‌دارد.

## ۱۱. فرمول‌ها و مقایسهٔ فیلدهای تاریخ جلالی (`sandbox/grist`)

فیلدهای Date/DateTime جلالی همان ستون‌های تاریخ معمولیِ Grist هستند و مقدارشان میلادیِ
(ثانیه‌های یونیکس) ذخیره می‌شود؛ جلالی فقط یک لایهٔ نمایش است. بنابراین **بین فیلدها** همه‌چیز
بدون هیچ تغییر دیگری کار می‌کند — ترتیبِ دو تاریخ در تقویم شمسی دقیقاً با ترتیب میلادی یکی است:

- `$A < $B`، `$A > TODAY()`، `DATEDIF($A, $B, "D")`، تفریق تاریخ‌ها؛ DATEDIF و سایر توابع
  تاریخِ Python روی اشیای `date`/`datetime` اجرا می‌شوند؛ خطای «unorderable types» فقط برای
  مقایسهٔ Date با Text رخ می‌دهد (رفتار upstream).
- نتیجهٔ فرمولی که تاریخ برمی‌گرداند در ستونی با ویدجت جلالی، جلالی نمایش داده می‌شود.
- منوی «Date helpers» (گروه DateAndTime در `GridViewMenusDateHelpers.ts`) همان DATEDIF را
  می‌سازد و روی فیلدهای جلالی هم درست است.

آنچه **کار نمی‌کرد** (و با این لایه اصلاح شد): لیترال‌های تاریخ داخلِ فرمول. مثلاً
`DATEDIF("۱۴۰۳/۰۱/۰۱", TODAY(), "D")` قبلاً `۱۴۰۳` را به‌عنوان *سال میلادی ۱۴۰۳* می‌خواند
(بی‌صدا، بدون خطا) یا با ارقام فارسی خطای parse می‌داد. حالا:

- `sandbox/grist/jalali.py` (جدید): همتای Pythonِ `app/common/jalali.ts` — همان الگوریتم
  ۳۳‌ساله (BREAKS) و همان قانون locale (`JALALI_LANGS`)، همان پنجرهٔ plausibility (۱۲۰۰–۱۵۰۰)
  و همان تعویض خودکار ماه/روز. تست تفاضلی با TS روی ~۲۲٬۰۰۰ روز نمونه و round-trip کامل، صفر
  مغایرت. `parse_jalali_string` همان شکل‌های ورودی (ارقام فارسی/عربی/fullwidth، اسامی ماه شمسی
  فارسی/انگلیسیِ کوتاه و کامل با نرمال‌سازی الف/ی/ک/ة، جداکننده‌های bidi، پسوند جلالی، زمان
  انتهایی، و نهایتاً null برای تاریخ‌های میلادیِ سال >۱۵۰۰) را می‌پذیرد.
- `sandbox/grist/functions/date.py` (تغییر): `_make_datetime`/`_make_date`/`DATEVALUE` قبل از
  dateutil، اگر سند روی تقویم شمسی باشد (`documentSettings.locale` فارسی/دری/… — همان چیزی که
  کلاینت می‌خواند)، رشته را Jalali می‌خوانند؛ در سند انگلیسی/میلادی رفتار بی‌تغییر می‌ماند.
  ارقام فارسی هم به‌صورت طبیعی (چون Python و dateutil با \d یونیکد کار می‌کنند) parse می‌شدند —
  مشکل فقط تقویم بود، که حل شد.
- عمداً **تغییر نکرد**: آرگومان‌های عددی `DATE()`, `EDATE()`, `EOMONTH()` و … میلادی می‌مانند
  (تغییر معنای آن‌ها، نتایجِ موجودِ سندهای فارسی را بی‌صدا جابه‌جا می‌کرد). برای لیترال شمسی
  داخل فرمول بنویسید `DATEVALUE("۱۴۰۳/۰۵/۱۲")` یا به ستون اشاره کنید، نه `DATE(1403, 5, 12)`.
- تست‌ها: `sandbox/grist/functions/test_jalali_date.py` (۱۶ تست؛ تبدیل، parse، لیترال در
  فرمول با monkeypatchِ `doc_uses_jalali`، و یک تست engine-level روی ستون‌های Date فرمولی).
  سوئیت کامل `python sandbox/grist/runtests.py` = ۷۴۶ تست سبز (۲ skipped از قبل).

**محدودیت باقی‌مانده:** `_get_global_tz`/`doc_uses_jalali` در زمان اجرا از DocInfo خوانده می‌شوند؛
اگر locale سند در وسط جلسه تغییر کند، فرمول‌های در حال اجرا تا re-eval شدنِ DocInfo همان تقویم
قبلی را می‌بینند (همان رفتار timezone در upstream). و import/paste هنوز از همان محدودیت
مستند (`parseDateStrict` پرچم per-column جلالی را نمی‌گیرد) تبعیت می‌کنند.

## ۱۲. نوع ستون «ساعت» (Time) — فرمت، ویرایشگر، فیلتر، ایمپورت/اکسپورت

یک نوعِ تازه به grist اضافه شده: `Time` (مثل DateTime، اما فقط زمان). کاربرد اصلی آن زمانِ
روز است، اما چون مقدارش «ثانیه از نیمه‌شب» و **بدون گرد کردن ۲۴ساعته** ذخیره می‌شود، ساعت‌های
bالاتر از ۲۳ (مثل «۲۶:۳۰» به معنای مدت) و منفی هم نگه داشته می‌شوند.

- **نمایش** (`app/common/ValueFormatter.ts` + `app/common/timeOfDay.ts` جدید): `TimeFormatter`
  قالب ردیف (`widgetOptions.timeFormat`، پیش‌فرض `HH:mm`) را می‌خواند و با ارقام محلی سند
  قالب‌بندی می‌کند؛ اعداد بالاتر از ۲۴ هم رندر می‌شوند (`formatTimeOfDay`). گزینهٔ جدید
  `WidgetOptions.timeFormat` به انتخاب‌گر قالب اضافه شده؛ ارقام مقایسه‌ای در فیلتر با ارقام
  لاتین انجام می‌شوند (`ValueFormatter` ارقام را قبل از مقایسه نرمال می‌کند).
- **ارقام در ورودی** (`app/common/parseDate.ts`، `app/common/ValueConverter.ts`): Parse حالت
  تایپ/پیست وقت را با `parseTimeOfDay` می‌گیرد (ارقام فارسی/عربی/تمام‌پهنا، `HH:mm`،
  `HH:mm:ss`، ممیز ثانیه، mersدیِ «ب.ظ/ق.ظ/عصر/صبح» و `AM/PM`، و ± ساعت‌های بزرگ مثل `26:30`)؛
  `parseDate`/`parseDateTime` و `standardizeTime` هم ورودی را اول از `normalizeTypedDateText`
  رد می‌کنند (§۵ را ببینید). یک پیش‌فیکس/پس‌فیکس عددی اضافه باعث می‌شود رشته نامعتبر شناخته
  شود (مثل upstream با تاریخ).
- **ویرایشگر** (`app/client/widgets/TimeEditor.ts` + `TimeTextBox.ts` جدید؛ معرفی در
  `UserTypeImpl.ts` و `UserType.ts`): `TimeTextBox` تنظیم `timeFormat` را به `TimeEditor`
  می‌دهد؛ `TimeEditor` یک فیلد عددیِ ساده با `DocTimeEditor` و نرمال‌سازی ارقام فارسی است؛
  مقایسهٔ نمایش در خود ویرایشگر همیشه لاتین است تا تأیید چک با مقدار واقعاً ذخیره‌شده مقایسه
  شود.
- **فیلتر** (`app/common/ColumnFilterFunc.ts`، `app/common/gristTypes.ts`): فیلتر بازه‌ای
  (`is:range`) برای `Time` فعال است؛ bounds به همان یکای ثانیه‌بر‌نیمه‌شب نرمال می‌شوند و
  `isTimeType()` در `gristTypes` همهٔ «زمان‌مانند»‌ها را تشخیص می‌دهد. منوی فیلتر
  (`ColumnFilterMenuModel.ts`) و `GristData` (تایپ‌های `Time`/Error/Unsupported) پشتیبانی
  می‌کنند؛ `GridViewMenus.ts` گزینهٔ ستون «Time» را به فهرست نوع‌ها اضافه می‌کند.
- **ایمپورت/اکسپورت**: `app/server/lib/DocStorage.ts` ستون SQLite نوع `TIME` را به
  `NUMERIC` نگاشت می‌کند (خود مقدار ثانیه‌بر‌نیمه‌شب است، مثل Date بر حسب روز)؛
  `ExportTableSchema.ts` فیلد `time` با `gristFormat: <timeFormat یا HH:mm>` می‌سازد.
  `ExcelFormatter.ts` سلول Time را به رشتهٔ `HH:mm` (با fractional seconds) می‌نویسد و مرجع
  numFmt را همان قالب `HH:MM` در اکسل برمی‌گزیند؛ `ExcelImporter` برای ستون‌های متنی، اعداد
  شناورِ اکسل را به ثانیه‌بر‌نیمه‌شب تبدیل می‌کند.
- **ChartView**: ستون Time مثل Numeric تلقی می‌شود (`isNumericLike`)؛ برای یاری plotly یک
  `clockGetter` مقدار را با همان قالبی که فیلد دارد (پیش‌فرض `HH:mm`) به رشتهٔ ساعت تبدیل
  می‌کند تا محور X خوانا بماند؛ برچسب‌های محور با ارقام لاتین و `false` برای ارقام محلی صدا
  زده می‌شوند.
- **فرمول‌ها** (`sandbox/grist/{objtypes,usertypes,moment,grist,formula_prompt}.py`):
  فرمول‌ها یک `GristTime` می‌بینند (زیرکلاس float؛ ثانیه‌بر‌نیمه‌شب، بدون گرد کردن ۲۴ساعته).
  جمع/تفریق آن با ثانیه‌های معمولی و با عددِ (که به **دقیقه** تعبیر می‌شود) کار می‌کند؛
  `time1 - time2` عددِ **دقیقه** می‌دهد تا `rec.End - rec.Start` مثل محاسبهٔ مدت طبیعی بماند.
  `datetime.timedelta` هم پذیرفته می‌شود. `GristTime.__repr__` هم «۵:۳۰»/«۲۶:۳۰» را به
  `HH:MM` می‌سازد تا نمایش خودکار Grist هم خوانا باشد. تبدیل‌ها: `Time ← datetime.time`
  (ثانیه‌بر‌نیمه‌شب)، `Time ← str` با همان قواعد `parse_time_of_day` (Latin/عربی/فارسی
  ارقام، ±، ممیز کسری، mersدی)، `Time ← datetime`/`datetime.date` (زمان داخل datetime
  برداشته می‌شود یا خطا)، `Time ← عدد` (مستقیم).
- **test**: `sandbox/grist/test_time_types.py` (تست‌های پایتون) و `app/common/timeOfDay.ts`
  + `test/common/timeOfDay.ts` (تست‌های TS) پوشش parse/format/round-trip را می‌دهند؛
  `yarn run test:common` = ۸۹۵ پاس. لیترال‌های زمانی داخل فرمول مثل `"2:30pm"` مستقیم
  parse می‌شوند؛ عددِ تنها (مثل `13300`) یک timestamp خام نیست — در فرمول به‌صورت دقیقه
  تعبیر می‌شود.
- **Locale‌ها**: تصمیم آگاهانه — فهرست currencies در `Locales.ts` تومان ایران (`IRT`) را
  با نام صریح «Iranian Toman (تومان)» اضافه می‌کند (Intl برایش ورودی ندارد) و
  `NumberFormat.ts` دو واحد بی‌علامتِ قابل‌استفاده در Intl (`IRR`/`IRT`) را خودمان رندر
  می‌کند: `PERSIAN_CURRENCY_SYMBOLS` + `buildNumericPartFormat()` و با LRI/PDI (U+2066/
  U+2069) جفت «علامت + عدد» را در RTL در یک راستا نگه می‌دارد.

**محدودیت‌های آگاهانه:**
- ورودی متنیِ خام «۱۳۳۰۰» در یک ستون **ریاضی** (عدد پانزده هزار است و نه ۱۳:۳۰) — برای
  نوشتن زمان در فرمول از رشته استفاده کنید؛ `GristTime + number` همیشه number را دقیقه
  می‌گیرد.
- `GristTime.__repr__` فقط تا `HH:MM`؛ ثانیه‌ها در آن نشان داده نمی‌شوند (نمایش خودکار Grist
  برای ثانیه‌های دقیق، ممیز کسری را می‌گذارد).
- **در مرورگر کلیک نشده**؛ فرم‌ها (`Forms/Field`, `FormRenderer`) مسیر `<input type="time">`
  را می‌سازند اما رنگ/کامپوننت مرورگر متفاوت است — دستی بررسی کنید.

## ۱۳. ویجت‌های سفارشی bundleشده (`plugins/grist-widgets/`) — گالری بدون اینترنت

مسئله: «Custom Widget» در grist گالری‌اش را از `GRIST_WIDGET_LIST_URL` (فهرست ریموت) یا از
pluginهای محلی که `components.widgets` دارند می‌خواند. این fork هر دو مجموعه‌ی ویجت‌های
منتشرشده را **داخل خود برنامه** می‌برد — به‌صورت یک built-in plugin — تا بدون اینترنت هم
در گالری دیده شوند و لازم نباشد `GRIST_WIDGET_LIST_URL` را روی چیزی ست کنیم (که فهرست خود
Grist Labs را *جایگزین* می‌کرد).

- **مسیر:** `plugins/grist-widgets/` (built-in plugin). `manifest.yml` آن فقط
  `components.widgets: widgets.json` را معرفی می‌کند. Grist پوشه‌ی plugin را روی
  `/widgets/grist-widgets/` (با تگ `/v/<tag>/`) سرو می‌کند؛ ارجاع‌های `grist-plugin-api.js`
  به نسخهٔ خودِ برنامه جایگزین می‌شوند (سرور این را خودش انجام می‌دهد).
- **`widgets.json`** همان فرمت «grist-widget» است؛ با `buildWidgetRepository(...,
  { localOnly: true })` خوانده می‌شود و `enableWidgetRepository` را خودبه‌خود روشن می‌کند
  (چون `server.getBundledWidgets().length > 0`). پیش‌نمایش/داکر باید **یک‌بار ری‌استارت** شود
  تا PluginManager plugin جدید را کشف کند؛ بعد، ویجت‌ها در منوی «Add new → Custom widgets»
  گالری ظاهر می‌شوند.
- **محتویات (۳۸ ویجت ثبت‌شده):**
  ۱) مجموعهٔ **رسمی** gristlabs/grist-widget (مخزن ~۵MB، Apache-2.0): actionbutton, calendar,
  clipboard, custom-widget-builder, drop-down, dropbox-embed, flashcards, inspect (۴ ابزار),
  invoices, map, markdown, notepad, pivottable, printlabels, purchase-orders, qrcode,
  renderhtml, rendervideo, viewer, whackacell — به‌همراه سه ویجت external که خود upstream در
  گالری رسمی مجاز کرده: `chart` (`gristlabs/custom-charts-widget`, gh-pages build, ~۱۴MB،
  «Advanced charts»)، `vibe-view` (~۰.۱MB) و `varamil/simplefilter` (~۰.۴MB).
  ۲) کاتالوگ **grist-widget-sdk** (MIT)، از برنچ غیرتغییرپذیر `widgets-dist`، زیر `<slug>/v0/`
  (کانال major upstream): attachment-viewer, bulk-editor, document-template,
  duplicate-finder, file-uploader, gantt, grouped-view, kanban-board, mermaid-diagram,
  record-editor, schema-viewer, signature-pad — **بدون `map` و `mail-merge`**.
- **تکراری‌های حذف‌شده (به‌نفع ویجت اصلیِ Grist):** `chart-builder` (SDK) حذف شد — همان کارِ
  `chart` رسمی gristlabs را می‌کرد؛ `record-selector` (SDK) حذف شد — همان کارِ `drop-down`
  رسمی gristlabs را می‌کرد (انتخاب رکورد از یک ستون). بقیهٔ جفت‌های ظاهراً مشابه عمداً ماندند:
  Image viewer (تصویر از آدرس URL)، Attachment viewer (فایل‌های پیوستِ رکورد + گالری)،
  renderhtml (HTML ساده)، Markdown و Notepad (سند متن‌محور، دو سبک ویرایش رسمی)، invoices و
  purchase-orders (دو نمونهٔ مختلفِ اسناد خودِ Grist)، grouped-view (گروه‌بندی + جمع‌ها) در
  برابر Pivot table (ساخت pivot کامل).
- **عمداً کنار گذاشته‌شده:** `jupyterlite` (~۳۶MB؛ پایتونِ کامل داخل مرورگر)؛ چهار ویجتی که
  خود upstream هم منتشر نکرده (exoplanet, inspect#columns, pedigree, timeline — فایل‌ها در
  بسته هستند اما در widgets.json نیستند؛ همان رفتار publish.js بالادستی است)؛ و `memes` و
  `stock-monitor` (package.json ندارند؛ فایل‌ها هست، منتشر نمی‌شوند).
- **ارجاع‌های `grist-plugin-api.js` به آدرس ریموت** (مثل docs.getgrist.com) در این بسته به
  `./grist-plugin-api.js` بازنویسی شده‌اند تا لایهٔ API آفلاین کار کند. بقیهٔ وابستگی‌های CDN
  (vue, moment, leaflet, CodeMirror/easymde/quill در ویجت‌های رسمی) دست‌نخورده‌اند — آن ویجت‌ها
  در زمان اجرا به اینترنت آن سرویس‌ها نیاز دارند، دقیقاً مثل گالری خودِ upstream. ویجت‌های
  SDK همهٔ وابستگی‌ها را inline دارند و آفلاین کامل‌اند.
- **نسخه/ارزآوری:** SDK — مطابق `widgets-dist` (iota: هر فولدر slug/v0 = آخرین 0.x منتشرشده)؛
  رسمی — مطابق تگ‌های زیرماژول upstream در v1.7.22. شناسه‌های ویجت دست‌نخورده مانده‌اند
  (`@gristlabs/widget-*`, `@grist-widgets/*/v0`, `@varamil/widget-simplefilter`) تا داکیومنت‌هایی
  که از قبل آن ویجت‌ها را دارند همین‌جا به‌روز شوند؛ `renderAfterReady`/`accessLevel` همان
  مقادیر بالادستی است.
- **آزمایش:** `readManifest` اسکریپتِ سرور (در `app/server/lib/manifest.ts`) با همین فایل
  green شده؛ با استابِ `GristServer` (`getPlugins`/`getPluginUrl`/`getTag`) خروجی
  `getWidgetsInPlugins` + `DiskWidgetRepository` تولید شد: ۳۸ ویجت، صفر شناسهٔ تکراری،
  همهٔ فایل‌های ارجاع‌شده روی دیسک حاضرند، urlها به `/v/<tag>/widgets/grist-widgets/…` ختم
  می‌شوند. چیزی در خود اپلیکیشن گالری دستی تست نشده — بعد از ری‌استارتِ پیش‌نمایش، «Add new
  → Widget → Custom widget» را باز کنید.
- **برای به‌روزرسانی:** محتواها را از نو بگیرید (همان منابع بالا)، `widgets.json` را با
  همان اسکریپت تولید کنید (SPEC.md + package.json هر ویجت منبع)، و فایل‌ها را به
  `added-files.txt` اضافه و `rerecord.sh` را اجرا کنید. فایل‌های بیلدشده را دستی ویرایش
  نکنید؛ ارجاع‌ها را عوض نکنید مگر برای همان الگوی grist-plugin-api.js.
- **لگ‌ها:** `log.info("Found N valid plugins")` در بوت سرور (با `GRIST_EXPERIMENTAL_PLUGINS`
  لازم نیست؛ این plugin experimental نیست).

## قبل از هر انتشار، این فهرست را ببینید

```bash
cd work/grist-core
node buildtools/sanitize_translations.js                       # rc=0
node buildtools/write_static_locales.js assets/locales ext/assets/locales
yarn run test:common
yarn run lint
grep -c 'html\[dir="rtl"\]' app/client/ui/Rtl.css            # ۱۳۱ قاعده؛ نباید صفر شود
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

`keys to translate` قرار نیست صفر باشد: حدود ۱۵۷۷ کلید عمداً غایب‌اند (§۹ را ببینید) تا در
صف Weblate بمانند؛ فقط `stale keys` باید صفر باشد. هرگز کلیدهای غایب را از `en.client.json`
کپی نکنید. `sanitize_translations.js` را دوباره اجرا کنید.
