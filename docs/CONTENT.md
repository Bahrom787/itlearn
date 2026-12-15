# Формат учебного контента

Весь контент лежит в `backend/app/content/` в YAML-файлах и загружается в PostgreSQL при старте backend
(`SEED_ON_STARTUP=true`) или командой `python -m app.cli seed`. Новые и изменённые материалы можно создавать
в админ-панели; файлы остаются «исходником по умолчанию».

```
content/
  courses/<slug>.yaml      курс: модули → уроки (теория, квиз, практика)
  problems/<topic>.yaml    отдельные задачи (список «Задачи», ежедневные задания, собеседования)
  projects/<slug>.yaml     мини-проекты из нескольких шагов
  interview/<slug>.yaml    треки подготовки к собеседованиям (вопросы + задачи)
  paths.yaml               карьерные пути (порядок курсов для дорожной карты)
```

Проверка контента:

```bash
cd backend
python -m app.cli validate-content          # схема и ссылки
python -m app.cli validate-content --run    # + прогон эталонных решений через judge (нужны Node и sandbox/judge/node_modules)
python -m app.cli validate-content --run --only python-   # только часть задач
```

`--run` проверяет, что эталонное решение (`solution`) проходит **все** тесты, и предупреждает, если заготовка
(`starter`) тоже проходит их.

## Курс

```yaml
slug: python-basics            # латиница, цифры, дефисы
title: Python с нуля
short: Переменные, условия, циклы, функции и коллекции
description: |                 # markdown
  ...
language: python               # python | javascript | typescript | react | html | css | sql | git | algorithms
level: beginner                # beginner | intermediate | advanced
color: "#3776ab"
icon: python                   # имя иконки во frontend (см. frontend/src/components/blocks/course-icon.tsx)
order: 10                      # порядок в каталоге
prerequisites: []              # slug курсов, которые стоит пройти раньше (рёбра дорожной карты)
tags: [основы]
outcomes:                      # «чему научитесь»
  - Писать функции и разбивать задачу на шаги
modules:
  - title: Первые шаги
    description: ...
    lessons:
      - slug: variables
        title: Переменные и типы
        minutes: 12
        xp: 10                 # XP за прочтение/квиз; задача урока даёт свой XP
        theory: |              # markdown: заголовки ##, списки, таблицы, блоки кода ```python
          ...
        quiz:                  # необязательно
          - question: Что выведет print(type(3.0))?
            options: ["<class 'int'>", "<class 'float'>", "<class 'str'>"]
            answer: 1          # индекс правильного варианта с нуля
            explanation: 3.0 — число с плавающей точкой.
        task:                  # необязательно: практика урока (формат — ниже)
          title: ...
```

Slug задачи урока по умолчанию — `<slug курса>-<slug урока>`.

## Задача

Общие поля:

| Поле | Описание |
| --- | --- |
| `title` | Название |
| `language` | `python`, `javascript`, `typescript`, `react`, `html`, `css`, `sql`, `git` |
| `difficulty` | `easy` (20 XP), `medium` (40 XP), `hard` (80 XP) |
| `xp` | Необязательно: своё количество XP |
| `statement` | Условие (markdown). Примеры ввода/вывода, ограничения |
| `starter` | Заготовка в редакторе (сигнатура функции, разметка …) |
| `solution` | Эталонное решение. **Ученику не показывается**, используется для проверки задачи и ИИ |
| `hints` | Последовательные подсказки: от лёгкого намёка к почти готовому шагу. Не код решения целиком |
| `tags` | Темы: `массивы`, `хеш-таблица`, `рекурсия`… |
| `minutes` | Оценка времени |
| `spec` | Как проверять (зависит от языка) |
| `tests` | Тесты. `hidden: true` — скрытый тест (ученик видит только «пройден/нет»). Хотя бы один тест открытый |

Отдельные задачи (`problems/*.yaml`) дополнительно имеют `slug` (обязателен), `category`
(`algorithms`, `data-structures`, `python`, `javascript`, `sql`, `web`…) и `interview: true`, если задача
типична для собеседований.

### Python / JavaScript / TypeScript — функция

```yaml
spec:
  mode: function          # по умолчанию
  function: two_sum       # имя функции, которую вызывает проверка
  compare: exact          # exact | unordered (порядок элементов списка не важен) | unordered_deep | text
  time_limit_ms: 2000     # лимит на один тест
tests:
  - args: [[2, 7, 11, 15], 9]     # аргументы вызова (JSON-значения)
    expected: [0, 1]
  - args_expr: "[list(range(100000)), 199997]"   # большой ввод: Python-выражение (вычисляется проверкой)
    expected_expr: "[99998, 99999]"
    hidden: true
```

* В JS/TS функцию не обязательно экспортировать: `function twoSum(nums, target) {}` найдётся по имени.
* TypeScript перед запуском проходит `tsc --strict`; ошибки типов показываются как ошибка компиляции.
  Отключить: `spec.typecheck: false`.
* Связные списки и деревья: `arg_types: [ListNode]`, `return_type: TreeNode`. Тест передаёт список
  (`[1, 2, 3]` или дерево в порядке обхода по уровням с `null`), проверка сама строит узлы. Классы `ListNode(val, next)`
  и `TreeNode(val, left, right)` доступны в коде ученика без импорта.
* Возвращаемые кортежи и множества превращаются в списки, `None`/`undefined` — в `null`.
* `args_expr`/`expected_expr` вычисляются с ограниченным набором встроенных функций (`range`, `list`, `len`…);
  внутри генераторов списков используйте только переменные цикла и литералы.
* `time_limit_ms` задаётся на всю задачу и учитывает подготовку аргументов, оставляйте запас.

### Решение на нескольких языках (`variants`)

Задачу-функцию (или класс, или ввод/вывод) можно предложить и на других языках с теми же тестами.
Ученик выбирает язык в редакторе.

```yaml
language: python
spec: {function: two_sum}
variants:
  javascript:
    function: twoSum          # имя функции в этом языке (по умолчанию как в spec)
    starter: |
      function twoSum(nums, target) {
      }
    solution: |
      function twoSum(nums, target) { ... }
```

### Класс (структуры данных)

```yaml
spec: {mode: class, class: MinStack}
tests:
  - ops: [[MinStack, []], [push, [3]], [push, [1]], [get_min, []], [pop, []], [get_min, []]]
    expected: [null, null, null, 1, 1, 3]   # первый элемент — конструктор
```

Имена методов в `ops` общие для всех языков задачи: если у задачи-класса есть вариант на JavaScript,
давайте методам однословные имена (`push`, `get`), чтобы они одинаково выглядели в Python и JS.

### Ввод/вывод (stdin → stdout)

```yaml
spec: {mode: io}
tests:
  - stdin: "3\n1 2 3\n"
    expected_stdout: "6\n"     # пробелы в конце строк и пустые строки в конце не важны
```

### React

Компонент рендерится в jsdom, к нему применяются события, затем проверяется итоговая разметка.

```yaml
language: react
spec: {mode: render, component: Counter}
tests:
  - props: {start: 5}
    events:
      - {type: click, selector: "button.inc"}
      - {type: input, selector: "input", value: "Ада"}   # также change, submit, keydown (key)
    checks:
      - {selector: ".value", text: "6", message: "После клика счётчик равен 6"}
```

Можно проверять и обычные функции (`mode: function`) — например, reducer.

### Проверки разметки (`checks`) для HTML и React

| Проверка | Смысл |
| --- | --- |
| `{selector: "nav a", count: 3}` | ровно N элементов (`min`/`max` — диапазон) |
| `{selector: "img", exists: true}` | элемент есть (`false` — его нет) |
| `{selector: "h1", text: "Привет"}` | текст элемента (пробелы нормализуются) |
| `{selector: "p", text_contains: "мир"}` | подстрока (без учёта регистра), `text_regex` — регулярное выражение |
| `{selector: "a", attr: href, equals: "/"}` | атрибут (`contains`, или просто наличие) |
| `{selector: "li", has_class: active}` | класс |
| `{text_contains: "©"}` | текст где угодно на странице (`text_not_contains` — такого текста нет) |
| `{selector: "li", index: 2, text: "Чай"}` | проверить не первый найденный элемент, а элемент с номером `index` (с нуля) |

У каждой проверки может быть `message` — человеческое описание, которое увидит ученик. Пишите его всегда.

### HTML

```yaml
language: html
tests:
  - name: Структура страницы
    checks:
      - {selector: "header nav", exists: true, message: "В header есть nav"}
```

### CSS

Ученик пишет только CSS; разметка задана в `spec.html` (используется для предпросмотра).

```yaml
language: css
spec:
  html: |
    <div class="card"><h2>Заголовок</h2></div>
tests:
  - checks:
      - {selector: ".card", property: display, value: flex, message: ".card — flex-контейнер"}
      - {selector: ".card", property: color, values: ["#fff", "#ffffff", "white"]}
      - {selector: ".card", property: grid-template-columns, contains: "repeat"}
      - {selector: ".card", media: "(max-width: 600px)", property: flex-direction, value: column}
      - {selector: ".card:hover"}           # просто есть правило с таким селектором
      - {property: gap}                     # свойство где угодно
```

Значения нормализуются: регистр, пробелы, `0px` → `0`, `0.5` → `.5`, `1.0em` → `1em`. Указывайте допустимые варианты в `values`.
Селектор сравнивается с селекторами правил (с нормализацией пробелов вокруг `>`, `+`, `~`), то есть `.card h2` и
`.card > h2` — разные селекторы: в условии называйте точный селектор и свойство (например, `background-color`, а не `background`).

Дополнительно: `media_only: true` — правило должно быть внутри любого `@media`; `dom: true` — проверка выполняется
не по CSS, а по разметке `spec.html` (как проверки HTML).

### SQL (SQLite)

```yaml
language: sql
spec:
  setup: |
    CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT, city TEXT);
    INSERT INTO users VALUES (1, 'Ада', 'Ташкент'), (2, 'Боб', 'Москва');
  ordered: true            # важен порядок строк (проверяется ORDER BY)
tests:
  - expected:
      columns: [name]      # необязательно: имена столбцов
      rows: [["Ада"]]
  - setup: "INSERT INTO users VALUES (3, 'Вика', 'Ташкент');"   # доп. данные для теста
    expected: {rows: [["Ада"], ["Вика"]]}
    hidden: true
  - check: "SELECT count(*) FROM users"   # для INSERT/UPDATE/DELETE: что проверить после кода ученика
    expected: {rows: [[3]]}
```

Сравнивается результат последнего запроса, вернувшего строки. Числа сравниваются с точностью 0.01.

### Git

Ученик пишет команды bash; каждый тест — новый каталог, `spec.setup` выполняется до кода ученика,
затем `checks` (команды автора) сравнивают состояние репозитория. Имя автора коммитов — `Learner`, ветка по умолчанию — `main`.

```yaml
language: git
spec:
  setup: |
    git init -q && echo "v1" > app.txt && git add . && git commit -qm "init"
tests:
  - checks:
      - {cmd: "git branch --show-current", expected: "feature", message: "Вы на ветке feature"}
      - {cmd: "git log --oneline | wc -l", expected: "2"}
      - {cmd: "git log -1 --format=%s", contains: "login"}
      - {cmd: "test -f notes.md", exit_code: 0}
```

## Мини-проект

```yaml
slug: todo-cli
title: Список дел
summary: ...
description: |   # markdown: что строим и зачем
language: python
level: beginner
xp_bonus: 150    # за прохождение всех шагов
steps:
  - title: Модель задачи
    task: { ... формат задачи, slug не нужен ... }
```

Шаги проходятся по порядку; заготовка следующего шага обычно содержит решение предыдущего.

## Трек собеседования

```yaml
slug: python-interview
title: Собеседование Python-разработчика
description: ...
topic: python
level: intermediate
tips: |          # markdown: как готовиться
questions:
  - question: Чем список отличается от кортежа?
    answer: |    # markdown: эталонный ответ, раскрывается по кнопке
    level: beginner
problems: [two-sum, valid-brackets]   # slug задач из problems/
```

## Пути (paths.yaml)

```yaml
paths:
  - slug: frontend
    title: Frontend-разработчик
    description: ...
    courses: [html-basics, css-basics, javascript-basics, typescript-basics, react-basics, git-basics]
```

## Правила для авторов

* YAML: строки с `: `, `#`, `{`, `[` берите в кавычки; варианты ответа квиза в виде `[a, b, c]` делятся по
  запятым, поэтому варианты с запятыми пишите списком с дефисами или в кавычках; `null` без кавычек — это пустое значение.
* Вывод команды в проверках Git сравнивается без начальных и конечных пробелов (`git status --porcelain`
  даёт ` M file`, пишите `expected: "M file"`).

* Весь текст — свой, оригинальный. Не копируйте условия и решения с LeetCode, Codecademy, freeCodeCamp и других сайтов.
* Пишите просто: короткие абзацы, пример → объяснение → типичная ошибка.
* Подсказки ведут к пониманию: сначала вопрос-намёк, потом идея, потом шаг алгоритма. Не выкладывайте всё решение.
* Скрытые тесты ловят граничные случаи (пустой ввод, отрицательные числа, повторы, большие данные).
