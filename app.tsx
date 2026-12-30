import { useEffect, useRef, useState } from "react";
import {
  definePluginApp,
  type ExperimentalCodeFenceRendererProps,
  type PluginMessageDirectiveProps,
} from "@get-bb/plugin-sdk/app";
import { html, http } from "./lesson.json";

// Only the packaged lesson runs script. Chat text never enters the frame.
const resize = `<script>
addEventListener("message", e => {
  if (e.source !== parent || e.data?.kind !== "visual-trace-theme") return;
  for (const [key,value] of e.data.values) document.documentElement.style.setProperty("--"+key, value);
  measure();
});
function measure() {
  parent.postMessage({kind:"visual-trace-height", height:document.body.getBoundingClientRect().height}, "*");
}
new ResizeObserver(measure).observe(document.body);
addEventListener("load", measure);
<\/script>`;
function prepare(document: string) {
  return document.replace(/<\/body>\s*<\/html>\s*$/i, () => resize + "</body></html>");
}
const iteratorLesson = prepare(html);
const httpLesson = prepare(http);

function Lesson({ attributes, source }: PluginMessageDirectiveProps) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(510);
  useEffect(() => {
    const target = frame.current;
    if (!target) return;
    function theme() {
      const css = getComputedStyle(document.documentElement);
      const tokens = ["foreground","card","muted-foreground","subtle-foreground","border",
        "surface-raised","surface-recessed","brand","success","warning","destructive",
        "primary","primary-foreground","accent","ring","radius","shadow-xs","font-sans","font-mono"];
      const values = tokens.map(key => [key, css.getPropertyValue("--" + key)]);
      target?.contentWindow?.postMessage({kind:"visual-trace-theme", values}, "*");
    }
    const observer = new MutationObserver(theme);
    observer.observe(document.documentElement, {attributes:true, attributeFilter:["class","style","data-theme"]});
    target.addEventListener("load", theme);
    theme();
    function receive(event: MessageEvent) {
      if (!frame.current || event.source !== frame.current.contentWindow ||
          event.data?.kind !== "visual-trace-height") return;
      const value = event.data.height;
      if (Number.isFinite(value)) setHeight(Math.min(4000, Math.max(100, Math.ceil(value) + 2)));
    }
    window.addEventListener("message", receive);
    return () => {
      observer.disconnect();
      target.removeEventListener("load", theme);
      window.removeEventListener("message", receive);
    };
  }, [attributes.lesson, Object.keys(attributes).length]);
  if ((attributes.lesson !== "exa" && attributes.lesson !== "http") || Object.keys(attributes).length !== 1)
    return <code>{source}</code>;
  const stream = attributes.lesson === "http";
  return <iframe ref={frame} title={stream ? "Reading a streaming HTTP response" : "Exa Ruby fused enumerator"} sandbox="allow-scripts"
    referrerPolicy="no-referrer" srcDoc={stream ? httpLesson : iteratorLesson}
    style={{ display: "block", width: "100%", border: 0, height, colorScheme: "inherit" }} />;
}

type Trace = {
  title: string;
  nodes: string[];
  steps: {active: number; text: string; values: string[]}[];
};

function label(value: unknown, limit: number) {
  return typeof value === "string" && value.trim().length > 0 && value.length <= limit;
}
function parse(code: string): Trace | null {
  if (code.length > 32768) return null;
  try {
    const {title, nodes, steps} = JSON.parse(code);
    if (!label(title, 100) || !Array.isArray(nodes) || nodes.length < 2 || nodes.length > 6 ||
        !nodes.every(n => label(n, 40)) || !Array.isArray(steps) ||
        steps.length < 1 || steps.length > 64) return null;
    for (const step of steps) {
      if (!Number.isInteger(step?.active) || step.active < 0 || step.active >= nodes.length ||
          !label(step.text, 360) || !Array.isArray(step.values) || step.values.length !== nodes.length ||
          !step.values.every((v: unknown) => label(v, 80))) return null;
    }
    return {title, nodes, steps};
  } catch {
    return null;
  }
}

function Player({title, nodes, steps}: Trace) {
  const [index, setIndex] = useState(0);
  const step = steps[index];
  const previous = steps[index - 1];
  const control = {background:"var(--secondary)",color:"var(--secondary-foreground)",cursor:"pointer",padding:"6px 12px", borderRadius:8, border:"1px solid var(--border)"};
  return <section aria-label={title} style={{overflowWrap:"anywhere", paddingBlock:12}}>
    <h3 style={{fontWeight:600}}>{title}</h3>
    <div>
      <ol style={{display:"grid", gridTemplateColumns:"repeat(auto-fit,minmax(min(126px,100%),1fr))",
        listStyle:"none", padding:0, marginBlock:14, gap:8}}>
        {nodes.map((node, i) => <li key={i} aria-current={step.active === i ? "step" : undefined}
          style={{padding:12, borderRadius:10, margin:0,
            background:step.active === i ? "var(--primary)" : "var(--muted)",
            color:step.active === i ? "var(--primary-foreground)" : "var(--foreground)"}}>
          <small>{i + 1}. {node}{step.active === i && <strong> (active)</strong>}</small>
          <div style={{fontFamily:"var(--font-mono)", marginTop:5}}>{step.values[i]}</div>
          {previous && previous.values[i] !== step.values[i] &&
            <small>Was {previous.values[i]}</small>}
        </li>)}
      </ol>
      <div aria-live="polite" aria-atomic="true">
        <strong>Step {index+1} of {steps.length}, {nodes[step.active]}</strong>
        <div>{step.text}</div>
      </div>
    </div>
    {steps.length > 1 && <div style={{display:"flex", gap:10, alignItems:"center", flexWrap:"wrap", marginTop:14}}>
      <button type="button" style={{...control,opacity:index ? 1 : .45,cursor:index ? "pointer":"default"}} disabled={!index} onClick={() => setIndex(index-1)}>Back</button>
      <span>{index+1} / {steps.length}</span>
      <button type="button" style={control}
        onClick={() => setIndex((index+1) % steps.length)}>{index+1 === steps.length ? "Restart" : "Next"}</button>
    </div>}
  </section>;
}

function Fence({code, status, Original}: ExperimentalCodeFenceRendererProps) {
  const trace = status === "closed" ? parse(code) : null;
  return trace ? <Player key={code} {...trace} /> : <Original />;
}

export default definePluginApp(app => {
  app.slots.messageDirective({id:"visual-trace", component:Lesson});
  app.slots.experimental_codeFenceRenderer({id:"trace", languages:["visual-trace"], component:Fence});
});
