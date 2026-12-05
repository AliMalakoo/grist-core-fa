import { FormLayoutNode, FormRenderer } from "app/client/components/FormRenderer";
import { setGlobals } from "app/client/lib/browserGlobals";
import { TypedFormData, typedFormDataToJson } from "app/client/lib/formUtils";

import { assert } from "chai";
import { dom, Observable } from "grainjs";
import { popGlobals, pushGlobals } from "grainjs/dist/cjs/lib/browserGlobals";
import { JSDOM, VirtualConsole } from "jsdom";

describe("Jalali form date", function() {
  it("submits a typed date and a picked date as UTC seconds, not alternate text", async function() {
    const win = new JSDOM("<!doctype html><html dir='rtl'><body></body></html>", {
      url: "https://example.org/", virtualConsole: new VirtualConsole(),
    }).window;
    pushGlobals(win);
    const oldGlobals = setGlobals(win as any);
    const oldDocument = (global as any).document;
    const oldFormData = (global as any).FormData;
    (global as any).document = win.document;
    (global as any).FormData = win.FormData;
    try {
      const node: FormLayoutNode = { id: "1", type: "Field", leaf: 1 };
      const renderer = FormRenderer.new(node, {
        fields: { 1: { colId: "When", question: "Date", description: "", type: "Date", refValues: null,
          options: { jalali: true, formRequired: true } } },
        rootLayoutNode: node, disabled: Observable.create(null, false), error: Observable.create(null, null),
      });
      const form = dom("form", renderer.render());
      win.document.body.appendChild(form);
      const input = form.querySelector<HTMLInputElement>(".test-form-jalali-date-input")!;
      input.value = "۱۴۰۵/۰۵/۲۵";
      input.dispatchEvent(new win.Event("input", { bubbles: true }));
      assert.isTrue(input.checkValidity());
      assert.deepEqual(typedFormDataToJson(new TypedFormData(form)),
        { When: Date.parse("2026-08-16T00:00:00Z") / 1000 });
      input.focus();
      const day = Array.from(form.querySelectorAll("button")).find(el => el.textContent === "۲۶");
      assert.isOk(day);
      day!.click();
      await new Promise(resolve => setTimeout(resolve, 5));
      assert.isTrue(input.checkValidity());
      assert.deepEqual(typedFormDataToJson(new TypedFormData(form)),
        { When: Date.parse("2026-08-17T00:00:00Z") / 1000 });
      renderer.reset();
      assert.deepEqual(typedFormDataToJson(new TypedFormData(form)), {});
      renderer.dispose();
      dom.domDispose(form);
    } finally {
      (global as any).document = oldDocument;
      (global as any).FormData = oldFormData;
      setGlobals(oldGlobals);
      popGlobals();
    }
  });

  it("submits Gregorian dates while displaying Jalali and preserves time", async function() {
    const win = new JSDOM("<!doctype html><html dir='rtl'><body></body></html>", {
      url: "https://example.org/", virtualConsole: new VirtualConsole(),
    }).window;
    pushGlobals(win);
    const oldGlobals = setGlobals(win as any);
    const oldDocument = (global as any).document;
    (global as any).document = win.document;
    try {
      const node: FormLayoutNode = { id: "1", type: "Field", leaf: 1 };
      const renderer = FormRenderer.new(node, {
        fields: { 1: { colId: "When", question: "Date", description: "", type: "DateTime", refValues: null,
          options: { jalali: true, formRequired: true } } },
        rootLayoutNode: node, disabled: Observable.create(null, false), error: Observable.create(null, null),
      });
      const form = dom("form", renderer.render());
      win.document.body.appendChild(form);
      const input = form.querySelector<HTMLInputElement>(".test-form-jalali-date-input")!;
      assert.isOk(input);
      input.value = "۱۴۰۵/۰۱/۰۱";
      input.dispatchEvent(new win.Event("input", { bubbles: true }));
      const time = form.querySelector<HTMLInputElement>('input[type="time"]')!;
      time.value = "09:45";
      time.dispatchEvent(new win.Event("input", { bubbles: true }));
      assert.equal(form.querySelector<HTMLInputElement>('input[name="When"]')!.value, "2026-03-21T09:45");
      input.focus();
      const day = Array.from(form.querySelectorAll("button")).find(el => el.textContent === "۲");
      assert.isOk(day, "Jalali picker should open on the selected month");
      day!.click();
      await new Promise(resolve => setTimeout(resolve, 5));
      assert.equal(input.value, "۱۴۰۵/۰۱/۰۲");
      assert.equal(form.querySelector<HTMLInputElement>('input[name="When"]')!.value, "2026-03-22T09:45");
      input.value = "۱۴۰۴/۱۲/۳۰";
      input.dispatchEvent(new win.Event("input", { bubbles: true }));
      assert.isFalse(input.checkValidity());
      renderer.reset();
      assert.equal(input.value, "");
      assert.isTrue(input.validity.valueMissing);
      assert.isFalse(input.validity.customError);
      renderer.dispose();
      dom.domDispose(form);
    } finally {
      (global as any).document = oldDocument;
      setGlobals(oldGlobals);
      popGlobals();
    }
  });
});
