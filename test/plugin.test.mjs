import {test, afterEach} from "node:test";
import assert from "node:assert/strict";
import {JSDOM} from "jsdom";
import {createElement as h} from "react";
import {loadPluginApp} from "@get-bb/plugin-sdk/testing/app";

const {window} = new JSDOM("<!doctype html>");
Object.assign(globalThis, {window, document: window.document, MutationObserver:window.MutationObserver, getComputedStyle:window.getComputedStyle});
const {render, fireEvent, cleanup} = await import("@testing-library/react");
const app = await loadPluginApp(() => import("../app.tsx"));
const directive = app.messageDirectives.find(d => d.id === "visual-trace").component;
const fence = app.codeFenceRenderers.find(f => f.languages.includes("visual-trace")).component;
afterEach(cleanup);

test("only the known lesson creates a sandbox, and only its frame can resize it", () => {
  const view = render(h(directive, {attributes:{lesson:"exa"}}));
  const frame = view.getByTitle("Exa Ruby fused enumerator");
  assert.equal(frame.getAttribute("sandbox"), "allow-scripts");
  assert.match(frame.srcdoc, /fused_enum/);
  const height = frame.style.height;
  const resize = (source, height) => fireEvent(window, new window.MessageEvent("message", {
    source, data:{kind:"visual-trace-height", height}
  }));
  resize(window, 420);
  assert.equal(frame.style.height, height);
  resize(frame.contentWindow, 420);
  assert.equal(frame.style.height,"422px");
  resize(frame.contentWindow, 1e6);
  assert.equal(frame.style.height,"4000px");
  view.rerender(h(directive, {attributes:{lesson:"exa", file:"other.html"},source:"unknown"}));
  assert.equal(view.container.textContent,"unknown");
});

const trace = {
  title:"Stream", nodes:["Producer","Consumer"],
  steps:[{active:0,values:["A","Empty"],text:"Read"},
    {active:1,values:["Empty","A"],text:"<img src=x>"}]
};
function block(data, status="closed") {
  return h(fence, {code:typeof data === "string" ? data : JSON.stringify(data), status,
    Original:() => h("code",null,"Source")});
}
test("a completed block steps forward, back and restarts, treating text as text", () => {
  const view = render(block(trace,"streaming"));
  view.getByText("Source");
  view.rerender(block(trace));
  assert.ok(view.getByText("Back").disabled);
  fireEvent.click(view.getByText("Next"));
  view.getByText("<img src=x>");
  assert.equal(view.container.querySelector("img"),null);
  assert.match(view.container.querySelector('[aria-current="step"]').textContent,/Consumer/);
  fireEvent.click(view.getByText("Back"));
  view.getByText("Read");
  fireEvent.click(view.getByText("Next"));
  fireEvent.click(view.getByText("Restart"));
  view.getByText("Read");
});
test("invalid or interrupted diagrams stay readable", () => {
  const view = render(block(trace,"unclosed"));
  view.getByText("Source");
  for (const data of ["{","x".repeat(32769),null,{}, {...trace,steps:[]},
    {...trace,steps:[null]}, {...trace,steps:[{...trace.steps[0],active:2}]},
    {...trace,steps:[{...trace.steps[0],values:["A"]}]}]) {
    view.rerender(block(data));
    view.getByText("Source");
  }
});
test("the lesson embeds the exact Ruby excerpts at their original line numbers", async () => {
  const {readFile} = await import("node:fs/promises");
  const html = await readFile("iterator.html","utf8");
  assert.equal(JSON.parse(await readFile("lesson.json","utf8")).html,html);
  for (const name of ["util","stream"]) {
    const source = (await readFile("test/exa/"+name+".rb","utf8")).split("\n");
    const rows = JSON.parse(html.split("const "+name.toUpperCase()+"_LINES = ")[1].split(";")[0]);
    for (const {n,t} of rows) assert.equal(source[n-1].trimStart(), t.trimStart());
  }
});
test("the HTTP directive selects the packaged simulation and rejects unknown lessons", async () => {
  const {readFile} = await import("node:fs/promises");
  const source = await readFile("http.html","utf8");
  assert.equal(JSON.parse(await readFile("lesson.json","utf8")).http, source);
  const view = render(h(directive,{attributes:{lesson:"http"}}));
  const frame = view.getByTitle("Reading a streaming HTTP response");
  assert.equal(frame.getAttribute("sandbox"),"allow-scripts");
  assert.match(frame.srcdoc,/Why do stars twinkle/);
  view.rerender(h(directive,{attributes:{lesson:"unknown"},source:"unknown"}));
  assert.equal(view.container.textContent,"unknown");
});

test("changes follow the preceding snapshot, even after Back and a new reply", () => {
  const view = render(block({...trace, steps:[
    ...trace.steps, {active:1, values:["Empty","Consumed"], text:"Finish"}
  ]}));
  const changes = () => view.queryAllByText(/^Was /).map(el=>el.textContent);
  assert.deepEqual(changes(), []);
  fireEvent.click(view.getByText("Next"));
  assert.deepEqual(changes(), ["Was A", "Was Empty"]);
  fireEvent.click(view.getByText("Next"));
  assert.deepEqual(changes(), ["Was A"]);
  assert.match(view.getByRole("region").textContent, /Step 3 of 3, Consumer/);
  fireEvent.click(view.getByText("Back"));
  assert.deepEqual(changes(), ["Was A", "Was Empty"]);
  view.rerender(block(trace));
  assert.deepEqual(changes(), []);
  assert.ok(view.getByText("Back").disabled);
});

test("the release check detects stale lessons without overwriting the bundle", async t => {
  const {mkdtemp, copyFile, mkdir, writeFile, readFile, rm} = await import("node:fs/promises");
  const {join} = await import("node:path");
  const {tmpdir} = await import("node:os");
  const {spawnSync} = await import("node:child_process");
  const cwd = await mkdtemp(join(tmpdir(),"visual-trace-"));
  t.after(() => rm(cwd, {recursive:true,force:true}));
  await mkdir(join(cwd,"scripts"));
  for (const file of ["scripts/embed.mjs","http.html","iterator.html","lesson.json"])
    await copyFile(file,join(cwd,file));
  const check = () => spawnSync(process.execPath, ["scripts/embed.mjs","--check"], {cwd,encoding:"utf8"});
  assert.equal(check().status,0);
  for (const file of ["http.html","iterator.html"]) {
    await writeFile(join(cwd,file),"changed");
    const result = check();
    assert.equal(result.status,1);
    assert.match(result.stderr,/lesson.json is stale/);
    assert.equal(await readFile(join(cwd,"lesson.json"),"utf8"),await readFile("lesson.json","utf8"));
    await copyFile(file,join(cwd,file));
  }
});
