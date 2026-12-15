"use strict";
/*
 * ITLearn judge helper for JavaScript, TypeScript and React (JSX).
 *
 *   node js_child.cjs --compile <src> <out.cjs> <loader> <exports>
 *       Bundles the learner's file to CommonJS with esbuild. React stays external so the
 *       component and react-dom share one React instance. Names listed in <exports> are
 *       collected into module.exports.__itl so plain `function foo() {}` works without `export`.
 *
 *   node js_child.cjs <fd>
 *       Reads {"file","mode","name","cases",...} from stdin, runs the cases and writes one JSON
 *       line per case to <fd>. It never receives expected values.
 */
const fs = require("fs");
const path = require("path");
const util = require("util");

const NM = process.env.NODE_PATH || path.join(__dirname, "node_modules");
const req = (name) => require(require.resolve(name, { paths: [NM, __dirname] }));

function compile(src, out, loader, exportsCsv) {
  const esbuild = req("esbuild");
  const names = (exportsCsv || "").split(",").filter((n) => /^[A-Za-z_$][\w$]*$/.test(n));
  let code = fs.readFileSync(src, "utf8");
  if (names.length) {
    const getters = names.map((n) => `${JSON.stringify(n)}: (typeof ${n} !== "undefined" ? ${n} : undefined)`).join(", ");
    code += `\n;module.exports.__itl = { ${getters} };\n`;
  }
  try {
    const result = esbuild.buildSync({
      stdin: { contents: code, loader, resolveDir: path.dirname(src), sourcefile: path.basename(src) },
      bundle: true,
      platform: "node",
      format: "cjs",
      target: "node20",
      jsx: "automatic",
      external: ["react", "react-dom", "react/*", "react-dom/*"],
      write: false,
      logLevel: "silent",
      sourcemap: "inline",
      sourcesContent: false,
    });
    fs.writeFileSync(out, result.outputFiles[0].text);
    process.exit(0);
  } catch (e) {
    const errors = (e.errors || []).map((x) => {
      const loc = x.location ? `${x.location.file}:${x.location.line}:${x.location.column + 1}: ` : "";
      const line = x.location && x.location.lineText ? `\n    ${x.location.lineText.trim()}` : "";
      return `${loc}ошибка: ${x.text}${line}`;
    });
    process.stdout.write(errors.join("\n") || String(e.message || e));
    process.exit(1);
  }
}

class ListNode {
  constructor(val = 0, next = null) {
    this.val = val;
    this.next = next;
  }
}
class TreeNode {
  constructor(val = 0, left = null, right = null) {
    this.val = val;
    this.left = left;
    this.right = right;
  }
}
const buildList = (vals) => (vals || []).reduceRight((next, v) => new ListNode(v, next), null);
function listValues(node) {
  const out = [];
  for (let n = 0; node && n < 100000; n++, node = node.next) out.push(node.val);
  return out;
}
function buildTree(vals) {
  if (!vals || !vals.length || vals[0] === null) return null;
  const nodes = vals.map((v) => (v === null ? null : new TreeNode(v)));
  let k = 1;
  for (const node of nodes) {
    if (!node) continue;
    node.left = k < nodes.length ? nodes[k++] : null;
    node.right = k < nodes.length ? nodes[k++] : null;
  }
  return nodes[0];
}
function treeValues(root) {
  const out = [];
  const q = [root];
  while (q.length) {
    const n = q.shift();
    if (!n) {
      out.push(null);
      continue;
    }
    out.push(n.val);
    q.push(n.left, n.right);
  }
  while (out.length && out[out.length - 1] === null) out.pop();
  return out;
}

function toJSON(value, kind, depth = 0) {
  if (depth > 50) return "…";
  if (kind === "ListNode" || value instanceof ListNode) return listValues(value);
  if (kind === "TreeNode" || value instanceof TreeNode) return treeValues(value);
  if (value === undefined) return null;
  if (value === null || typeof value === "boolean" || typeof value === "string") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : String(value);
  if (typeof value === "bigint") return value.toString();
  if (Array.isArray(value)) return value.map((v) => toJSON(v, null, depth + 1));
  if (value instanceof Set) {
    return [...value].map((v) => toJSON(v, null, depth + 1)).sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1));
  }
  if (value instanceof Map) {
    const o = {};
    for (const [k, v] of value) o[String(k)] = toJSON(v, null, depth + 1);
    return o;
  }
  if (typeof value === "function") return `[function ${value.name || "anonymous"}]`;
  if (typeof value === "object") {
    const o = {};
    for (const k of Object.keys(value)) o[k] = toJSON(value[k], null, depth + 1);
    return o;
  }
  return String(value);
}

function formatError(e) {
  if (e instanceof RangeError && /call stack/i.test(e.message)) {
    return "RangeError: слишком глубокая рекурсия (проверьте базовый случай)";
  }
  const head = e && e.name ? `${e.name}: ${e.message}` : `Ошибка: ${String(e)}`;
  const frames = String((e && e.stack) || "")
    .split("\n")
    .filter((l) => /solution\.(js|ts|jsx)/.test(l))
    .slice(0, 5)
    .map((l) => "  " + l.trim().replace(/\(?[^\s(]*\/(solution\.[a-z]+)/, "($1"));
  return head + (frames.length ? "\n" + frames.join("\n") : "");
}

const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

async function runChild(fd) {
  const send = (obj) => fs.writeSync(fd, JSON.stringify(obj) + "\n");
  const job = JSON.parse(fs.readFileSync(0, "utf8").split("\n")[0]);
  globalThis.ListNode = ListNode;
  globalThis.TreeNode = TreeNode;

  let logs = [];
  const capture = (...args) => {
    logs.push(args.map((a) => (typeof a === "string" ? a : util.inspect(a, { depth: 4 }))).join(" "));
  };
  for (const m of ["log", "info", "warn", "error", "debug", "table"]) console[m] = capture;

  let React, act, createRoot;
  if (job.mode === "render") {
    const { JSDOM } = req("jsdom");
    const dom = new JSDOM("<!doctype html><html><body></body></html>", { pretendToBeVisual: true });
    const w = dom.window;
    globalThis.window = w;
    globalThis.document = w.document;
    for (const k of ["navigator", "HTMLElement", "HTMLInputElement", "HTMLTextAreaElement", "HTMLSelectElement", "Node",
      "Event", "MouseEvent", "KeyboardEvent", "getComputedStyle", "requestAnimationFrame", "cancelAnimationFrame"]) {
      try {
        Object.defineProperty(globalThis, k, { value: w[k], configurable: true, writable: true });
      } catch {
        /* ignore */
      }
    }
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    React = req("react");
    act = React.act;
    createRoot = req("react-dom/client").createRoot;
  }

  let mod;
  try {
    mod = require(job.file);
  } catch (e) {
    send({ type: "load_error", error: formatError(e), stdout: logs.join("\n").slice(0, 4000) });
    return;
  }
  const lookup = (name) => {
    if (!name) return undefined;
    const own = mod && mod.__itl ? mod.__itl[name] : undefined;
    return own !== undefined ? own : mod ? mod[name] || (mod.default && mod.default.name === name ? mod.default : undefined) : undefined;
  };
  const target = lookup(job.name);
  if (job.mode !== "render" && typeof target !== "function") {
    const what = job.mode === "class" ? "Класс" : "Функция";
    send({ type: "load_error", error: `${what} \`${job.name}\` не найдена. Не меняйте её имя из заготовки.` });
    return;
  }
  send({ type: "loaded" });

  const argTypes = job.arg_types || [];
  for (let i = 0; i < job.cases.length; i++) {
    const c = job.cases[i];
    logs = [];
    const t0 = process.hrtime.bigint();
    const ms = () => Number((process.hrtime.bigint() - t0) / 1000000n);
    try {
      let value;
      if (job.mode === "class") {
        const ops = c.ops;
        const obj = new target(...(clone(ops[0][1]) || []));
        value = [null];
        for (const op of ops.slice(1)) {
          if (typeof obj[op[0]] !== "function") throw new TypeError(`у объекта нет метода ${op[0]}()`);
          let r = obj[op[0]](...(clone(op[1]) || []));
          if (r && typeof r.then === "function") r = await r;
          value.push(toJSON(r));
        }
      } else if (job.mode === "render") {
        const Comp = lookup(c.component) || (c.component === "App" && mod.default) || mod.default;
        if (typeof Comp !== "function") throw new Error(`Компонент ${c.component} не найден`);
        const container = document.createElement("div");
        document.body.appendChild(container);
        const root = createRoot(container);
        await act(async () => root.render(React.createElement(Comp, c.props || {})));
        for (const ev of c.events || []) {
          const el = container.querySelector(ev.selector);
          if (!el) throw new Error(`Элемент «${ev.selector}» не найден для события ${ev.type}`);
          await act(async () => {
            if (ev.type === "click") {
              el.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
            } else if (ev.type === "input" || ev.type === "change") {
              const proto = el instanceof window.HTMLTextAreaElement ? window.HTMLTextAreaElement.prototype
                : el instanceof window.HTMLSelectElement ? window.HTMLSelectElement.prototype : window.HTMLInputElement.prototype;
              const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
              setter.call(el, ev.value == null ? "" : String(ev.value));
              el.dispatchEvent(new window.Event("input", { bubbles: true }));
              el.dispatchEvent(new window.Event("change", { bubbles: true }));
            } else if (ev.type === "submit") {
              el.dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
            } else if (ev.type === "keydown") {
              el.dispatchEvent(new window.KeyboardEvent("keydown", { key: ev.key, bubbles: true }));
            }
          });
        }
        value = container.innerHTML;
        await act(async () => root.unmount());
        container.remove();
      } else {
        const args = (c.args || []).map((a, k) => {
          const kind = argTypes[k];
          if (kind === "ListNode") return buildList(a);
          if (kind === "TreeNode") return buildTree(a);
          return clone(a);
        });
        let r = target(...args);
        if (r && typeof r.then === "function") r = await r;
        value = toJSON(r, job.return_type);
      }
      send({ type: "result", i, ok: true, value, stdout: logs.join("\n").slice(0, 4000), ms: ms() });
    } catch (e) {
      send({ type: "result", i, ok: false, error: formatError(e), stdout: logs.join("\n").slice(0, 4000), ms: ms() });
    }
  }
}

if (process.argv[2] === "--compile") {
  compile(process.argv[3], process.argv[4], process.argv[5], process.argv[6]);
} else {
  runChild(Number(process.argv[2])).then(
    () => process.exit(0),
    (e) => {
      try {
        fs.writeSync(Number(process.argv[2]), JSON.stringify({ type: "load_error", error: formatError(e) }) + "\n");
      } catch {
        /* ignore */
      }
      process.exit(1);
    },
  );
}
