/**
 * Ready-made spec/tests (and matching starter/solution) per language and check mode,
 * taken from docs/CONTENT.md. A template passes "Проверить задачу" as is.
 */

import type { TaskMode, TaskSpec, TestCase } from "@/lib/admin-types";
import type { Language } from "@/lib/types";

export type TaskTemplate = {
  id: string;
  label: string;
  mode: TaskMode;
  spec: TaskSpec;
  tests: TestCase[];
  starter: string;
  solution: string;
};

/** Mirrors content_schema.DEFAULT_MODE / ALLOWED_MODES. */
export const DEFAULT_MODE: Record<Language, TaskMode> = {
  python: "function",
  javascript: "function",
  typescript: "function",
  react: "render",
  html: "checks",
  css: "checks",
  sql: "query",
  git: "shell",
};

export const ALLOWED_MODES: Record<Language, TaskMode[]> = {
  python: ["function", "class", "io"],
  javascript: ["function", "class", "io"],
  typescript: ["function", "class", "io"],
  react: ["render", "function"],
  html: ["checks"],
  css: ["checks"],
  sql: ["query"],
  git: ["shell"],
};

export const MODE_LABELS: Record<TaskMode, string> = {
  function: "Функция",
  class: "Класс (операции)",
  io: "Ввод/вывод",
  render: "React-рендер",
  checks: "Проверки разметки",
  query: "SQL-запрос",
  shell: "Команды git",
};

const PY_FUNCTION: TaskTemplate = {
  id: "python-function",
  label: "Функция",
  mode: "function",
  spec: { mode: "function", function: "two_sum", compare: "exact", time_limit_ms: 2000 },
  tests: [
    { name: "Пример из условия", args: [[2, 7, 11, 15], 9], expected: [0, 1] },
    { args: [[3, 2, 4], 6], expected: [1, 2] },
    { name: "Повторяющиеся числа", args: [[3, 3], 6], expected: [0, 1], hidden: true },
  ],
  starter: "def two_sum(nums, target):\n    pass\n",
  solution:
    "def two_sum(nums, target):\n    seen = {}\n    for i, x in enumerate(nums):\n        if target - x in seen:\n            return [seen[target - x], i]\n        seen[x] = i\n    return []\n",
};

const PY_CLASS: TaskTemplate = {
  id: "python-class",
  label: "Класс (структура данных)",
  mode: "class",
  spec: { mode: "class", class: "MinStack" },
  tests: [
    {
      name: "Минимум после pop",
      ops: [["MinStack", []], ["push", [3]], ["push", [1]], ["get_min", []], ["pop", []], ["get_min", []]],
      expected: [null, null, null, 1, 1, 3],
    },
  ],
  starter: "class MinStack:\n    def __init__(self):\n        pass\n\n    def push(self, x):\n        pass\n\n    def pop(self):\n        pass\n\n    def get_min(self):\n        pass\n",
  solution:
    "class MinStack:\n    def __init__(self):\n        self.items = []\n        self.mins = []\n\n    def push(self, x):\n        self.items.append(x)\n        self.mins.append(min(x, self.mins[-1]) if self.mins else x)\n\n    def pop(self):\n        self.mins.pop()\n        return self.items.pop()\n\n    def get_min(self):\n        return self.mins[-1]\n",
};

const PY_IO: TaskTemplate = {
  id: "python-io",
  label: "Ввод/вывод (stdin → stdout)",
  mode: "io",
  spec: { mode: "io" },
  tests: [
    { stdin: "3\n1 2 3\n", expected_stdout: "6\n" },
    { stdin: "1\n-5\n", expected_stdout: "-5\n", hidden: true },
  ],
  starter: "# Прочитайте n и n чисел, выведите их сумму\n",
  solution: "n = int(input())\nnums = list(map(int, input().split()))\nprint(sum(nums))\n",
};

const JS_FUNCTION: TaskTemplate = {
  id: "javascript-function",
  label: "Функция",
  mode: "function",
  spec: { mode: "function", function: "twoSum", compare: "exact", time_limit_ms: 2000 },
  tests: PY_FUNCTION.tests,
  starter: "function twoSum(nums, target) {\n}\n",
  solution:
    "function twoSum(nums, target) {\n  const seen = new Map();\n  for (let i = 0; i < nums.length; i++) {\n    if (seen.has(target - nums[i])) return [seen.get(target - nums[i]), i];\n    seen.set(nums[i], i);\n  }\n  return [];\n}\n",
};

const JS_CLASS: TaskTemplate = {
  id: "javascript-class",
  label: "Класс (структура данных)",
  mode: "class",
  spec: { mode: "class", class: "Counter" },
  tests: [{ ops: [["Counter", [5]], ["inc", []], ["inc", []]], expected: [null, 6, 7] }],
  starter: "class Counter {\n  constructor(start) {}\n  inc() {}\n}\n",
  solution: "class Counter {\n  constructor(start) {\n    this.n = start;\n  }\n  inc() {\n    return ++this.n;\n  }\n}\n",
};

const TS_FUNCTION: TaskTemplate = {
  ...JS_FUNCTION,
  id: "typescript-function",
  starter: "export function twoSum(nums: number[], target: number): number[] {\n  return [];\n}\n",
  solution:
    "export function twoSum(nums: number[], target: number): number[] {\n  const seen = new Map<number, number>();\n  for (let i = 0; i < nums.length; i++) {\n    const j = seen.get(target - nums[i]);\n    if (j !== undefined) return [j, i];\n    seen.set(nums[i], i);\n  }\n  return [];\n}\n",
};

const TS_CLASS: TaskTemplate = {
  ...JS_CLASS,
  id: "typescript-class",
  starter: "export class Counter {\n  constructor(start: number) {}\n  inc(): number {\n    return 0;\n  }\n}\n",
  solution: "export class Counter {\n  n: number;\n  constructor(start: number) {\n    this.n = start;\n  }\n  inc(): number {\n    return ++this.n;\n  }\n}\n",
};

const REACT_RENDER: TaskTemplate = {
  id: "react-render",
  label: "Рендер компонента и события",
  mode: "render",
  spec: { mode: "render", component: "Counter" },
  tests: [
    { name: "Начальное значение", props: { start: 5 }, checks: [{ selector: ".value", text: "5", message: "Счётчик показывает start" }] },
    {
      name: "Клик увеличивает",
      props: { start: 0 },
      events: [
        { type: "click", selector: "button.inc" },
        { type: "click", selector: "button.inc" },
      ],
      checks: [{ selector: ".value", text: "2", message: "После двух кликов счётчик равен 2" }],
    },
  ],
  starter: "import { useState } from 'react'\n\nexport function Counter({ start = 0 }) {\n  return <div></div>\n}\n",
  solution:
    "import { useState } from 'react'\n\nexport function Counter({ start = 0 }) {\n  const [n, setN] = useState(start)\n  return (\n    <div>\n      <span className=\"value\">{n}</span>\n      <button className=\"inc\" onClick={() => setN(n + 1)}>+</button>\n    </div>\n  )\n}\n",
};

const REACT_FUNCTION: TaskTemplate = {
  id: "react-function",
  label: "Функция (reducer)",
  mode: "function",
  spec: { mode: "function", function: "reducer" },
  tests: [
    { args: [{ count: 1 }, { type: "inc" }], expected: { count: 2 } },
    { args: [{ count: 1 }, { type: "reset" }], expected: { count: 0 }, hidden: true },
  ],
  starter: "export function reducer(state, action) {\n  return state\n}\n",
  solution:
    "export function reducer(state, action) {\n  switch (action.type) {\n    case 'inc':\n      return { count: state.count + 1 }\n    case 'reset':\n      return { count: 0 }\n    default:\n      return state\n  }\n}\n",
};

const HTML_CHECKS: TaskTemplate = {
  id: "html-checks",
  label: "Проверки разметки",
  mode: "checks",
  spec: {},
  tests: [
    {
      name: "Структура страницы",
      checks: [
        { selector: "header nav", exists: true, message: "В header есть nav" },
        { selector: "nav a", count: 3, message: "В навигации три ссылки" },
        { selector: "h1", text: "Привет", message: "Заголовок h1 — «Привет»" },
      ],
    },
  ],
  starter: "<header>\n  <!-- навигация -->\n</header>\n",
  solution:
    "<header>\n  <nav>\n    <a href=\"/\">Главная</a>\n    <a href=\"/courses\">Курсы</a>\n    <a href=\"/about\">О нас</a>\n  </nav>\n</header>\n<h1>Привет</h1>\n",
};

const CSS_CHECKS: TaskTemplate = {
  id: "css-checks",
  label: "Проверки CSS",
  mode: "checks",
  spec: { html: '<div class="card">\n  <h2>Заголовок</h2>\n  <p>Текст карточки</p>\n</div>' },
  tests: [
    {
      name: "Флексбокс",
      checks: [
        { selector: ".card", property: "display", value: "flex", message: ".card — flex-контейнер" },
        { selector: ".card", property: "gap", message: "Между элементами задан gap" },
      ],
    },
    {
      name: "Мобильная версия",
      checks: [{ selector: ".card", media: "(max-width: 600px)", property: "flex-direction", value: "column", message: "На узком экране элементы в столбик" }],
    },
  ],
  starter: ".card {\n}\n",
  solution: ".card {\n  display: flex;\n  gap: 16px;\n}\n\n@media (max-width: 600px) {\n  .card {\n    flex-direction: column;\n  }\n}\n",
};

const SQL_QUERY: TaskTemplate = {
  id: "sql-query",
  label: "SQL-запрос",
  mode: "query",
  spec: {
    mode: "query",
    setup:
      "CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT, age INT);\nINSERT INTO users VALUES (1, 'Ада', 30), (2, 'Боб', 17), (3, 'Вика', 45);",
    ordered: true,
  },
  tests: [
    { name: "Совершеннолетние по имени", expected: { columns: ["name"], rows: [["Ада"], ["Вика"]] } },
    { setup: "INSERT INTO users VALUES (4, 'Глеб', 20);", expected: { rows: [["Ада"], ["Вика"], ["Глеб"]] }, hidden: true },
  ],
  starter: "-- Выведите имена пользователей от 18 лет по алфавиту\n",
  solution: "SELECT name FROM users WHERE age >= 18 ORDER BY name;\n",
};

const GIT_SHELL: TaskTemplate = {
  id: "git-shell",
  label: "Команды git",
  mode: "shell",
  spec: { mode: "shell", setup: 'git init -q && echo "v1" > app.txt && git add . && git commit -qm "init"' },
  tests: [
    {
      checks: [
        { cmd: "git branch --show-current", expected: "feature", message: "Вы на ветке feature" },
        { cmd: "git log --oneline | wc -l", expected: "2", message: "В истории два коммита" },
      ],
    },
  ],
  starter: "# Создайте ветку feature и закоммитьте файл notes.md\n",
  solution: "git checkout -b feature\necho '# Заметки' > notes.md\ngit add notes.md\ngit commit -m 'Add notes'\n",
};

export const TEMPLATES: Record<Language, TaskTemplate[]> = {
  python: [PY_FUNCTION, PY_CLASS, PY_IO],
  javascript: [JS_FUNCTION, JS_CLASS],
  typescript: [TS_FUNCTION, TS_CLASS],
  react: [REACT_RENDER, REACT_FUNCTION],
  html: [HTML_CHECKS],
  css: [CSS_CHECKS],
  sql: [SQL_QUERY],
  git: [GIT_SHELL],
};

/** One new test case for the given mode, appended by "Добавить тест". */
export function blankTest(mode: TaskMode): TestCase {
  switch (mode) {
    case "function":
      return { name: "Новый тест", args: [], expected: null };
    case "class":
      return { ops: [["ClassName", []], ["method", []]], expected: [null, null] };
    case "io":
      return { stdin: "", expected_stdout: "" };
    case "render":
      return { props: {}, events: [], checks: [{ selector: "", text: "", message: "" }] };
    case "checks":
      return { checks: [{ selector: "", exists: true, message: "" }] };
    case "query":
      return { expected: { columns: [], rows: [] } };
    case "shell":
      return { checks: [{ cmd: "", expected: "", message: "" }] };
  }
}

/** Short human description of a test for the tests list. */
export function describeTest(t: TestCase, mode: TaskMode): string {
  const s = (v: unknown) => {
    const text = JSON.stringify(v);
    return text && text.length > 60 ? text.slice(0, 57) + "…" : (text ?? "");
  };
  switch (mode) {
    case "function":
      return t.args_expr ? `(${t.args_expr}) → ${t.expected_expr ?? s(t.expected)}` : `(${(t.args ?? []).map(s).join(", ")}) → ${t.expected_expr ?? s(t.expected)}`;
    case "class":
      return `${t.ops?.length ?? 0} операций`;
    case "io":
      return `stdin ${s(t.stdin ?? "")} → ${s(t.expected_stdout ?? "")}`;
    case "query":
      return t.check ? `check: ${t.check}` : `${(t.expected as { rows?: unknown[] } | undefined)?.rows?.length ?? 0} строк`;
    default:
      return `${t.checks?.length ?? 0} проверок`;
  }
}
