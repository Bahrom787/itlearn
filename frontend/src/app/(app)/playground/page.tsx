"use client";

import { AlertTriangle, CheckCircle2, Clock3, Eye, Loader2, Play, RotateCcw, Terminal, XCircle } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";

import { CourseIcon } from "@/components/blocks/course-icon";
import { CodeEditor } from "@/components/editor/code-editor";
import { Page, PageHeader } from "@/components/layout/app-shell";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ApiError, post } from "@/lib/api";
import type { RunResult } from "@/lib/core-types";
import { DIRECTION_COLORS } from "@/lib/core/labels";
import { errorText } from "@/lib/core/use-api";
import { cn } from "@/lib/utils";

type Lang = "python" | "javascript" | "typescript" | "sql" | "git" | "html" | "css" | "react";
type WebFile = "html" | "css" | "js";

const LANGS: { value: Lang; label: string; kind: "run" | "web" }[] = [
  { value: "python", label: "Python", kind: "run" },
  { value: "javascript", label: "JavaScript", kind: "run" },
  { value: "typescript", label: "TypeScript", kind: "run" },
  { value: "sql", label: "SQL", kind: "run" },
  { value: "git", label: "Git (shell)", kind: "run" },
  { value: "html", label: "HTML + CSS + JS", kind: "web" },
  { value: "css", label: "CSS", kind: "web" },
  { value: "react", label: "React", kind: "web" },
];

const STARTERS: Record<Exclude<Lang, "html" | "css">, string> = {
  python: `# Песочница Python: пишите что угодно и нажмите «Запустить» (Ctrl+Enter)
def greet(name: str) -> str:
    return f"Привет, {name}!"

names = ["Аня", "Борис", "Вика"]
for n in names:
    print(greet(n))

print("Сумма квадратов 1..10 =", sum(i * i for i in range(1, 11)))
`,
  javascript: `// Песочница JavaScript (Node.js)
const words = ["замыкание", "промис", "прототип", "цикл событий"];

const byLength = [...words].sort((a, b) => a.length - b.length);
console.log("По длине:", byLength.join(", "));

const counter = (() => {
  let n = 0;
  return () => ++n;
})();
console.log(counter(), counter(), counter());
`,
  typescript: `// Песочница TypeScript
type Task = { title: string; done: boolean; xp: number };

const tasks: Task[] = [
  { title: "Прочитать урок", done: true, xp: 10 },
  { title: "Решить задачу", done: false, xp: 40 },
];

const earned = tasks.filter((t) => t.done).reduce((sum, t) => sum + t.xp, 0);
console.log(\`Заработано XP: \${earned}\`);
`,
  sql: `-- Запрос выполняется к базе, подготовленной во вкладке «Схема и данные»
SELECT language, COUNT(*) AS courses, AVG(lessons) AS avg_lessons
FROM courses
GROUP BY language
ORDER BY courses DESC;
`,
  git: `# Команды выполняются в пустой папке
git init -q .
echo "# Мой проект" > README.md
git add README.md
git -c user.name="Ученик" -c user.email="me@example.com" commit -qm "Первый коммит"
git log --oneline
git status
`,
  react: `// Компонент App отрисовывается в окне предпросмотра
function App() {
  const [count, setCount] = React.useState(0);
  return (
    <main style={{ fontFamily: "system-ui", padding: 24 }}>
      <h1>Привет из React!</h1>
      <p>Вы нажали {count} раз(а)</p>
      <button onClick={() => setCount(count + 1)}>Нажми меня</button>
    </main>
  );
}
`,
};

const SQL_SETUP = `CREATE TABLE courses (id INTEGER PRIMARY KEY, title TEXT, language TEXT, lessons INTEGER);
INSERT INTO courses (title, language, lessons) VALUES
  ('Основы Python', 'python', 12),
  ('Алгоритмы на Python', 'python', 10),
  ('JavaScript с нуля', 'javascript', 14),
  ('SQL для аналитика', 'sql', 9);
`;

const WEB_STARTER: Record<WebFile, string> = {
  html: `<main class="card">
  <h1>Привет, ITLearn!</h1>
  <p>Меняйте HTML, CSS и JS — предпросмотр обновится сам.</p>
  <button id="btn">Нажми меня</button>
</main>
`,
  css: `body {
  margin: 0;
  min-height: 100vh;
  display: grid;
  place-items: center;
  font-family: system-ui, sans-serif;
  background: linear-gradient(135deg, #312e81, #0e7490);
}

.card {
  background: white;
  padding: 32px;
  border-radius: 20px;
  box-shadow: 0 20px 50px rgb(0 0 0 / 0.25);
  text-align: center;
}

button {
  border: 0;
  border-radius: 10px;
  padding: 10px 18px;
  background: #4f46e5;
  color: white;
  cursor: pointer;
}
`,
  js: `const btn = document.getElementById("btn");
let clicks = 0;
btn.addEventListener("click", () => {
  clicks += 1;
  btn.textContent = "Нажато: " + clicks;
});
`,
};

const STORAGE_KEY = "itlearn.playground.v1";

type Saved = { lang: Lang; code: Partial<Record<Lang, string>>; web: Record<WebFile, string>; setup: string };

function loadSaved(): Saved {
  const fallback: Saved = { lang: "python", code: {}, web: { ...WEB_STARTER }, setup: SQL_SETUP };
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const s = JSON.parse(raw) as Partial<Saved>;
    return {
      lang: LANGS.some((l) => l.value === s.lang) ? (s.lang as Lang) : "python",
      code: s.code ?? {},
      web: { ...WEB_STARTER, ...(s.web ?? {}) },
      setup: typeof s.setup === "string" ? s.setup : SQL_SETUP,
    };
  } catch {
    return fallback;
  }
}

/** Escapes `</script` so user code cannot close the inline script early. */
const inline = (code: string) => code.replace(/<\/script/gi, "<\\/script");

function buildWebDoc(web: Record<WebFile, string>): string {
  return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${web.css.replace(/<\/style/gi, "<\\/style")}</style></head><body>${web.html}<script>${inline(web.js)}</script></body></html>`;
}

function buildReactDoc(code: string): string {
  return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<script src="https://unpkg.com/react@18/umd/react.development.js" crossorigin></script>
<script src="https://unpkg.com/react-dom@18/umd/react-dom.development.js" crossorigin></script>
<script src="https://unpkg.com/@babel/standalone@7/babel.min.js" crossorigin></script>
<style>body{margin:0}#__err{color:#b91c1c;font:13px/1.5 ui-monospace,monospace;white-space:pre-wrap;padding:16px}</style></head>
<body><div id="root"></div><pre id="__err"></pre>
<script>window.addEventListener("error",function(e){document.getElementById("__err").textContent=String(e.message||e.error)});</script>
<script type="text/babel" data-presets="react">
${inline(code)}
try { ReactDOM.createRoot(document.getElementById("root")).render(React.createElement(typeof App === "function" ? App : function(){ return React.createElement("p", null, "Объявите компонент App"); })); }
catch (e) { document.getElementById("__err").textContent = String(e); }
</script></body></html>`;
}

function Output({ result, error, running, lang }: { result: RunResult | null; error: string | null; running: boolean; lang: Lang }) {
  if (running) {
    return (
      <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Выполняем в песочнице…
      </div>
    );
  }
  if (error) {
    return (
      <Alert variant="destructive">
        <AlertTriangle />
        <AlertTitle>Не удалось запустить</AlertTitle>
        <AlertDescription>{error}</AlertDescription>
      </Alert>
    );
  }
  if (!result) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-sm text-muted-foreground">
        <Terminal className="size-8 opacity-50" />
        Нажмите «Запустить» или Ctrl+Enter — здесь появится вывод программы.
      </div>
    );
  }
  const ok = result.status === "ok";
  const timeout = result.status === "timeout";
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-medium",
            ok ? "bg-success/15 text-success" : timeout ? "bg-warning/20 text-highlight-foreground dark:text-warning" : "bg-destructive/15 text-destructive",
          )}
        >
          {ok ? <CheckCircle2 className="size-3.5" /> : timeout ? <Clock3 className="size-3.5" /> : <XCircle className="size-3.5" />}
          {ok ? "Успешно" : timeout ? "Превышено время" : "Ошибка"}
        </span>
        {result.time_ms != null && <span className="text-muted-foreground tabular-nums">{result.time_ms} мс</span>}
        {result.exit_code != null && result.exit_code !== 0 && <span className="text-muted-foreground">код выхода {result.exit_code}</span>}
      </div>
      {result.message && <p className="text-sm text-destructive">{result.message}</p>}
      {result.tables?.map((t, i) => (
        <div key={i} className="overflow-x-auto rounded-xl border">
          <table className="w-full text-sm">
            <thead className="bg-muted/60">
              <tr>
                {t.columns.map((c) => (
                  <th key={c} className="border-b px-3 py-2 text-left font-mono text-xs font-semibold">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {t.rows.map((row, r) => (
                <tr key={r} className="border-b last:border-0">
                  {row.map((cell, c) => (
                    <td key={c} className="px-3 py-1.5 font-mono text-xs">
                      {cell === null ? <span className="text-muted-foreground">NULL</span> : String(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {t.rows.length === 0 && <p className="px-3 py-2 text-xs text-muted-foreground">Запрос не вернул строк</p>}
          {t.truncated && <p className="border-t px-3 py-2 text-xs text-muted-foreground">Показаны не все строки</p>}
        </div>
      ))}
      {lang === "sql" && ok && !result.tables?.length && <p className="text-sm text-muted-foreground">Запрос выполнен, результата нет.</p>}
      {result.stdout ? (
        <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-code-bg p-3 font-mono text-[13px] leading-relaxed">{result.stdout}</pre>
      ) : (
        lang !== "sql" && ok && <p className="text-sm text-muted-foreground">Программа ничего не вывела.</p>
      )}
      {result.stderr && (
        <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-xl border border-destructive/30 bg-destructive/5 p-3 font-mono text-[13px] leading-relaxed text-destructive">
          {result.stderr}
        </pre>
      )}
    </div>
  );
}

export default function PlaygroundPage() {
  const [saved, setSaved] = React.useState<Saved>(loadSaved);
  const [webFile, setWebFile] = React.useState<WebFile>(() => (saved.lang === "css" ? "css" : "html"));
  const [stdin, setStdin] = React.useState("");
  const [running, setRunning] = React.useState(false);
  const [result, setResult] = React.useState<RunResult | null>(null);
  const [runError, setRunError] = React.useState<string | null>(null);
  const [preview, setPreview] = React.useState("");

  const lang = saved.lang;
  const meta = LANGS.find((l) => l.value === lang)!;
  const isWeb = meta.kind === "web";
  const code = lang === "html" || lang === "css" ? "" : (saved.code[lang] ?? STARTERS[lang]);

  // Persist drafts (debounced).
  React.useEffect(() => {
    const t = window.setTimeout(() => {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
      } catch {
        /* storage full or disabled */
      }
    }, 400);
    return () => window.clearTimeout(t);
  }, [saved]);

  // Live preview for HTML/CSS/React, debounced so typing stays smooth.
  const doc = !isWeb ? "" : lang === "react" ? buildReactDoc(saved.code.react ?? STARTERS.react) : buildWebDoc(saved.web);
  React.useEffect(() => {
    if (!doc) return;
    const t = window.setTimeout(() => setPreview(doc), preview ? 450 : 0);
    return () => window.clearTimeout(t);
    // `preview` only decides the first, immediate render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc]);

  const setLang = (v: string) => {
    const next = v as Lang;
    setSaved((s) => ({ ...s, lang: next }));
    if (next === "css") setWebFile("css");
    if (next === "html") setWebFile("html");
    setResult(null);
    setRunError(null);
  };

  const setCode = (v: string) => setSaved((s) => ({ ...s, code: { ...s.code, [s.lang]: v } }));
  const setWeb = (v: string) => setSaved((s) => ({ ...s, web: { ...s.web, [webFile]: v } }));

  function reset() {
    if (isWeb && lang !== "react") setSaved((s) => ({ ...s, web: { ...WEB_STARTER } }));
    else
      setSaved((s) => {
        const c = { ...s.code };
        delete c[s.lang];
        return { ...s, code: c, setup: s.lang === "sql" ? SQL_SETUP : s.setup };
      });
    setResult(null);
    setRunError(null);
    toast.success("Код сброшен к примеру");
  }

  const run = React.useCallback(async () => {
    if (isWeb || running) return;
    setRunning(true);
    setRunError(null);
    try {
      const r = await post<RunResult>("/playground/run", { language: lang, code, stdin: lang === "sql" ? "" : stdin, setup: lang === "sql" ? saved.setup : "" });
      setResult(r);
    } catch (e) {
      setResult(null);
      setRunError(e instanceof ApiError && e.status === 503 ? "Песочница для запуска кода сейчас недоступна. Попробуйте позже." : errorText(e, "Ошибка запуска"));
    } finally {
      setRunning(false);
    }
  }, [isWeb, running, lang, code, stdin, saved.setup]);

  const editorLanguage = isWeb ? (lang === "react" ? "react" : webFile === "js" ? "javascript" : webFile) : lang;
  const editorValue = isWeb ? (lang === "react" ? (saved.code.react ?? STARTERS.react) : saved.web[webFile]) : code;
  const onEditorChange = isWeb && lang !== "react" ? setWeb : setCode;

  return (
    <Page className="max-w-7xl">
      <PageHeader
        title="Песочница"
        description="Свободная практика без проверок: запускайте Python, JavaScript, TypeScript, SQL и Git на сервере или верстайте с живым предпросмотром."
        actions={
          <>
            <Select value={lang} onValueChange={setLang}>
              <SelectTrigger className="h-10 w-48" aria-label="Язык">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LANGS.map((l) => (
                  <SelectItem key={l.value} value={l.value}>
                    <CourseIcon icon={l.value} color={DIRECTION_COLORS[l.value]} size="sm" className="size-5 rounded-md [&_svg]:size-3" />
                    {l.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button variant="outline" size="icon" className="size-10" onClick={reset} aria-label="Сбросить к примеру">
              <RotateCcw />
            </Button>
            {!isWeb && (
              <Button size="lg" className="h-10" onClick={() => void run()} disabled={running}>
                {running ? <Loader2 className="animate-spin" /> : <Play className="fill-current" />}
                Запустить
              </Button>
            )}
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="overflow-hidden rounded-2xl border bg-code-bg shadow-sm">
          <div className="flex h-11 items-center gap-1 border-b bg-card px-2">
            {isWeb && lang !== "react" ? (
              (["html", "css", "js"] as WebFile[]).map((f) => (
                <button
                  key={f}
                  type="button"
                  aria-pressed={webFile === f}
                  onClick={() => setWebFile(f)}
                  className={cn("rounded-md px-3 py-1 font-mono text-xs font-medium text-muted-foreground transition-colors hover:text-foreground", webFile === f && "bg-muted text-foreground")}
                >
                  {f === "html" ? "index.html" : f === "css" ? "style.css" : "script.js"}
                </button>
              ))
            ) : (
              <span className="px-2 font-mono text-xs text-muted-foreground">
                {{ python: "main.py", javascript: "main.js", typescript: "main.ts", sql: "query.sql", git: "commands.sh", react: "App.jsx", html: "", css: "" }[lang]}
              </span>
            )}
            <span className="ml-auto hidden px-2 text-[11px] text-muted-foreground sm:block">{isWeb ? "Предпросмотр обновляется автоматически" : "Ctrl+Enter — запуск"}</span>
          </div>
          <div className="h-[420px] lg:h-[560px]">
            <CodeEditor
              value={editorValue}
              onChange={onEditorChange}
              language={editorLanguage}
              modelKey={`playground-${lang}-${isWeb && lang !== "react" ? webFile : "main"}`}
              onRun={() => void run()}
            />
          </div>
        </div>

        <div className="flex min-h-0 flex-col gap-4">
          {isWeb ? (
            <div className="flex min-h-[420px] flex-1 flex-col overflow-hidden rounded-2xl border bg-card shadow-sm lg:min-h-[605px]">
              <div className="flex h-11 items-center gap-2 border-b px-4 text-sm font-medium">
                <Eye className="size-4 text-primary" /> Предпросмотр
                {lang === "react" && <span className="ml-auto text-[11px] font-normal text-muted-foreground">React и Babel загружаются с unpkg.com</span>}
              </div>
              <iframe title="Предпросмотр страницы" srcDoc={preview} sandbox="allow-scripts" className="w-full flex-1 bg-white" />
            </div>
          ) : (
            <>
              <div className="rounded-2xl border bg-card p-4 shadow-sm">
                <Label htmlFor={lang === "sql" ? "sql-setup" : "stdin"} className="mb-2 text-xs font-medium text-muted-foreground">
                  {lang === "sql" ? "Схема и данные (выполняются перед запросом)" : "Ввод программы (stdin)"}
                </Label>
                {lang === "sql" ? (
                  <Textarea
                    id="sql-setup"
                    value={saved.setup}
                    onChange={(e) => setSaved((s) => ({ ...s, setup: e.target.value }))}
                    className="h-32 font-mono text-xs"
                    spellCheck={false}
                  />
                ) : (
                  <Textarea
                    id="stdin"
                    value={stdin}
                    onChange={(e) => setStdin(e.target.value)}
                    placeholder={lang === "git" ? "Не используется для Git" : "Строки, которые программа прочитает через input() / stdin"}
                    disabled={lang === "git"}
                    className="h-20 font-mono text-xs"
                    spellCheck={false}
                  />
                )}
              </div>
              <div className="min-h-64 flex-1 overflow-auto rounded-2xl border bg-card p-4 shadow-sm" aria-live="polite">
                <div className="mb-3 flex items-center gap-2 text-sm font-medium">
                  <Terminal className="size-4 text-primary" /> Вывод
                </div>
                <Output result={result} error={runError} running={running} lang={lang} />
              </div>
            </>
          )}
        </div>
      </div>
    </Page>
  );
}
