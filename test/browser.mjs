import {test} from "node:test";
import assert from "node:assert/strict";
import {build} from "esbuild";
import {chromium} from "playwright-core";

// Mount the production bundle with the three host imports it consumes.
// Separately, plugin.test.mjs checks registration with the BB SDK harness.
const harness = await build({bundle:true,write:false,define:{"process.env.NODE_ENV":'"production"'},
  stdin:{resolveDir:process.cwd(),contents:`
    import * as react from "react";
    import * as jsxRuntime from "react/jsx-runtime";
    import {createRoot} from "react-dom/client";
    globalThis.__bbPluginRuntime={react,jsxRuntime,pluginSdkApp:{definePluginApp:fn=>fn}};
    const root=createRoot(document.body.appendChild(document.createElement("main")));
    import("./dist/app.js").then(({default:register})=>register({slots:{
      messageDirective({component}){root.render(react.createElement(component,{attributes:{lesson:location.pathname.slice(1)}}))},
      experimental_codeFenceRenderer(){}
    }}));
  `}});
test("the packaged chat frame runs offline and fits the chat column", async t => {
  // Keep the sandboxed iframe and its parent on the same display scale in Chrome.
  const deviceScaleFactor = process.env.SHOTS ? 2 : 1;
  const browser = await chromium.launch({channel:process.env.CHROME_CHANNEL || "chrome",
    args:[`--force-device-scale-factor=${deviceScaleFactor}`]});
  t.after(() => browser.close());
  for (const [width,scheme] of [[710,"light"], [360,"dark"], [320,"light"], [1100,"dark"]]) {
    for (const lesson of ["http","exa"]) {
      const page = await browser.newPage({viewport:{width,height:1100}, colorScheme:scheme,
        offline:true, reducedMotion:"reduce", deviceScaleFactor});
      const errors = [];
      page.on("pageerror", e => errors.push(e.message));
      await page.route("https://chat.test/"+lesson, route => route.fulfill({contentType:"text/html",
        body:"<!doctype html><style>body{margin:0;color-scheme:light dark;background:Canvas;color:CanvasText}</style><body></body>"}));
      await page.goto("https://chat.test/"+lesson);
      page.on("request", r => { if (/^https?:/.test(r.url())) errors.push(r.url()) });
      await page.addScriptTag({content:harness.outputFiles[0].text});
      page.setDefaultTimeout(4000);
      const frame = page.frameLocator("iframe");
      const click = selector => frame.locator(selector).click();
      const check = async () => {
        await frame.locator("main").waitFor();
        const size = await frame.locator("body").evaluate(async body => {
          for(let i=0;i<30 && Math.abs(body.offsetHeight+2-innerHeight)>2;i++)
            await new Promise(resolve=>requestAnimationFrame(resolve));
          return [document.documentElement.scrollWidth,document.documentElement.scrollHeight,innerWidth,innerHeight]
        });
        assert.ok(size[0] <= size[2] && size[1] <= size[3], "overflow at "+size);
        assert.deepEqual(errors,[]);
      };
      const checkHostTheme = async () => {
        // Override the OS preference at runtime, as BB does when switching themes.
        const dark = scheme === "light";
        await page.evaluate(dark => {
          document.documentElement.style.cssText = dark
            ? "--card:#191921;--foreground:#fafafa;--surface-raised:#282830;--primary:#ddddee;--primary-foreground:#111122;--muted-foreground:#ccccdd;--brand:#87aaff;--radius:13px"
            : "--card:#fafafa;--foreground:#191921;--surface-raised:#eeeefa;--primary:#111122;--primary-foreground:#ddddee;--muted-foreground:#333344;--brand:#1450a3;--radius:13px";
        },dark);
        await frame.locator('html[style*="--radius"]').waitFor();
        const style = (selector,key) => frame.locator(selector).first().evaluate((el,key)=>getComputedStyle(el)[key],key);
        if (lesson === "exa") {
          assert.equal(await style(".diagram-wrap","backgroundColor"),dark?"rgb(40, 40, 48)":"rgb(238, 238, 250)");
          assert.equal(await style("#btn-play","color"),dark?"rgb(17, 17, 34)":"rgb(221, 221, 238)");
          assert.equal(await style("#arr-muted path","fill"),dark?"rgb(204, 204, 221)":"rgb(51, 51, 68)");
        }
        // Normalize CSS rgb() and color-mix() to sRGB before comparing luminance.
        const contrast = await frame.locator("main").evaluate((main,lesson) => {
          const ctx = document.createElement("canvas").getContext("2d");
          const light = color => {
            ctx.fillStyle = color;
            ctx.fillRect(0,0,1,1);
            const [r,g,b] = Array.from(ctx.getImageData(0,0,1,1).data, v => {
              const c = v/255;
              return c<=.04045 ? c/12.92 : ((c+.055)/1.055)**2.4;
            });
            return .2126*r+.7152*g+.0722*b;
          };
          const styles = selector => getComputedStyle(main.querySelector(selector));
          const pairs = lesson === "http"
            ? [["#stream",".live"],["#incremental",".live"],["#buffer","article:last-child"]]
            : [[".svg-title",".svg-node.active-brand"]];
          return pairs.map(([text,surface]) => {
            const a = light(lesson==="http"?styles(text).color:styles(text).fill);
            const b = light(lesson==="http"?styles(surface).backgroundColor:styles(surface).fill);
            return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
          });
        }, lesson);
        assert.ok(contrast.every(ratio=>ratio>=4.5), lesson+" contrast "+contrast);
      };
      if (lesson==="http") {
        const read = id => frame.locator("#"+id).textContent();
        const seek = ms => frame.locator("#seek").evaluate((el,ms) => {
          el.value = ms;
          el.dispatchEvent(new Event("input",{bubbles:true}));
        },ms);
        await check();
        if (process.env.SHOTS) await page.locator("iframe").screenshot({path:process.env.SHOTS+"/http"+width+".png"});
        assert.equal(await read("stream"),"Moving air bends starlight on its way to your eyes.");
        assert.equal(await read("buffer"),"");
        const prior = await read("wire");
        await click("#drop");
        assert.equal(await read("wire"),prior);
        assert.doesNotMatch(await read("insight"),/unfinished/);
        for (const [ms,action] of [[0,"drop"],[150,"stop"]]) {
          await seek(ms);
          await click("#"+action);
          assert.equal(await read("wire"),"No headers received.");
          assert.equal(await read("status"),"No reply");
          assert.equal(await read("early"),"None");
          assert.equal(await read("late"),"None");
          assert.match(await read("cleanup"),/before a response/);
          assert.match(await read("insight"),action==="drop"?/Connection lost/:/stopped reading/);
        }
        await seek(2400);
        await click("#stop");
        assert.match(await read("insight"),/stopped reading/);
        assert.equal(await read("late"),"None");
        await click("#reset");
        await seek(500);
        assert.equal(await read("early"),"Waiting");
        await seek(600);
        assert.equal(await read("stream"),"Moving air");
        await seek(3050);
        const split = await read("wire");
        await click("#drop");
        assert.equal(await read("wire"),split);
        assert.match(await read("insight"),/Connection lost.*unfinished/);
        assert.equal(await read("stream"),"Moving air bends starlight on its way to your eyes.");
        await click("summary");
        await check();
        assert.match(await read("wire"),/text\/event-stream/);
        assert.match(await read("cleanup"),/Only complete events/);
        assert.match(await frame.locator(".fragment").evaluate(el=>getComputedStyle(el).backgroundImage),/repeating-linear-gradient/);
        if (process.env.SHOTS) await page.locator("iframe").screenshot({path:process.env.SHOTS+"/dropped"+width+".png"});
        await page.emulateMedia({reducedMotion:"no-preference"});
        await click("#play");
        await frame.getByRole("button",{name:"Pause"}).waitFor();
        const sparkle = () => frame.locator(".spark").evaluate(el=>getComputedStyle(el).animationName);
        assert.equal(await sparkle(),"twinkle");
        await click("#play");
        assert.equal(await sparkle(),"none");
        await page.emulateMedia({reducedMotion:"reduce"});
        await seek(5800);
        await click("#play");
        await frame.getByRole("button",{name:"Replay"}).waitFor();
        assert.equal(await read("early"),"0.6 s");
        assert.equal(await read("late"),"6.0 s");
        assert.equal(await read("stream"),await read("buffer"));
        assert.match(await read("buffer"),/flicker\.$/);
        await check();
        await checkHostTheme();
        await page.close();
        continue;
      }
      const metrics = () => frame.locator(".metric-v").allTextContents();
      await check();
      if (process.env.SHOTS) await page.locator("iframe").screenshot({path:process.env.SHOTS+"/"+width+".png"});
      if (width===710) {
        await click("#btn-step");
        const animation = () => frame.locator(".wire-active").first().evaluate(el=>getComputedStyle(el).animationName);
        await click("#btn-play");
        assert.equal(await animation(),"none");
        await page.emulateMedia({reducedMotion:"no-preference"});
        assert.equal(await animation(),"flowDash");
        await click("#btn-play");
        assert.equal(await animation(),"none");
        await page.emulateMedia({reducedMotion:"reduce"});
      }
      for(const mode of ["normal","break","error"]) {
        await click("#tab-"+mode);
        const n = mode==="normal"?3:2;
        for(let i=0;i<n;i++) await click("#btn-step");
        assert.deepEqual(await metrics(),["false",n+" / 3","0","0"]);
        await click("#btn-step");
        assert.deepEqual(await metrics(),["true",n+" / 3","0","1"]);
        if (mode==="break" && process.env.SHOTS) await page.locator("iframe").screenshot({path:process.env.SHOTS+"/ensure"+width+".png"});
        await click("#btn-step");
        await click("#btn-force-close");
        assert.deepEqual(await metrics(),["true",n+" / 3","2","1"]);
        await check();
      }
      for(const mode of ["break","error"]) {
        await click("#tab-"+mode);
        await click("#btn-force-close");
        await click("[data-step='2']");
        assert.match(await frame.locator("#nar-text").innerText(),mode==="break"?/after close.*breaks/:/after close.*exception/);
        assert.deepEqual(await metrics(),["true","2 / 3","1","1"]);
      }
      await click("#btn-reset");
      await click("#btn-force-close");
      await click("#btn-force-close");
      await click("#btn-back");
      assert.deepEqual(await metrics(),["true","0 / 3","1","1"]);
      await click("#btn-step");
      assert.deepEqual(await metrics(),["true","1 / 3","1","1"]);
      await click("#btn-back");
      await click("#btn-back");
      assert.deepEqual(await metrics(),["false","0 / 3","0","0"]);
      await click("#btn-force-close");
      await click("[data-step='3']");
      assert.deepEqual(await metrics(),["true","2 / 3","1","1"]);
      assert.match(await frame.locator("#nar-text").innerText(),/skips it/);
      await click("#btn-step");
      assert.deepEqual(await metrics(),["true","2 / 3","2","1"]);
      assert.match(await frame.locator("#flow-svg title").textContent(),/Exa/);
      assert.match(await frame.locator("#flow-svg desc").textContent(),/2 of 3 lines read/);
      await click("details:first-of-type summary");
      assert.match(await frame.locator("#code-stream").innerText(),/32–63 omitted/);
      await check();
      await click("details:last-of-type summary");
      await check();
      for (let i=1;i<=3;i++) {
        await click("#poll");
        await check();
        const weight = await frame.locator("#fused span").last().evaluate(el=>getComputedStyle(el).fontWeight);
        assert.equal(weight,i===3?"700":"400");
      }
      assert.equal(await frame.locator("#plain span").last().innerText(),"Some(B)");
      assert.equal(await frame.locator("#fused span").last().innerText(),"None");
      await check();
      if (process.env.SHOTS) await frame.locator(".comparison").screenshot({path:process.env.SHOTS+"/rust"+width+".png"});
      await click("#btn-reset");
      await checkHostTheme();
      await page.close();
    }
  }
});
