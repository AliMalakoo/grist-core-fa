import { setGlobals } from "app/client/lib/browserGlobals";
import { buildFormMessagePage } from "app/client/ui/FormContainer";
import { FormPage } from "app/client/ui/FormPage";

import { assert } from "chai";
import { dom, Observable } from "grainjs";
import { popGlobals, pushGlobals } from "grainjs/dist/cjs/lib/browserGlobals";
import { JSDOM, VirtualConsole } from "jsdom";

describe("Published form presentation", function() {
  it("omits branding and the framing help menu, including on message pages", function() {
    const win = new JSDOM("<!doctype html><html><body></body></html>", {
      url: "https://example.org/", virtualConsole: new VirtualConsole(),
    }).window;
    pushGlobals(win);
    const oldGlobals = setGlobals(win as any);
    const oldWindow = (global as any).window;
    const oldDocument = (global as any).document;
    (global as any).window = win;
    (global as any).document = win.document;
    (win as any).gristConfig = { formFraming: "border" };
    try {
      const layout = { id: "root", type: "Layout", children: [] };
      const page: any = Object.create(FormPage.prototype);
      page._model = {
        form: Observable.create(null, { formFieldsById: {} }),
        formLayout: Observable.create(null, layout),
        submitting: Observable.create(null, false),
      };
      page._error = Observable.create(null, null);
      const form = dom("div", page._buildFormPageDom());
      const message = buildFormMessagePage(() => "Success");
      win.document.body.append(form, message);
      for (const el of [form, message]) {
        assert.isNull(el.querySelector("footer"));
        assert.isNull(el.querySelector('a[href*="getgrist.com"]'));
        assert.notInclude(el.textContent, "Powered by");
      }
      assert.isNull(form.querySelector('[aria-label="Grist Form"]'));
      dom.domDispose(form);
      dom.domDispose(message);
    } finally {
      (global as any).window = oldWindow;
      (global as any).document = oldDocument;
      setGlobals(oldGlobals);
      popGlobals();
    }
  });
});
