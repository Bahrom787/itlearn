"""Command line tools.

    python -m app.cli validate-content [--run] [--only SUBSTRING] [-j 4] [--files a.yaml b.yaml]
    python -m app.cli seed [--force]
    python -m app.cli create-admin EMAIL
"""

from __future__ import annotations

import argparse
import asyncio
import os
import sys
import time


async def _validate(run: bool, only: str | None, jobs: int, files: list[str] | None = None) -> int:
    from pathlib import Path

    from .services.content_files import ContentError, load_bundle, task_record

    try:
        bundle = load_bundle(only_files=[Path(f) for f in files] if files else None)
    except ContentError as exc:
        print("Ошибки в контенте:\n" + str(exc))
        return 1
    tasks = bundle.all_tasks()
    lessons = sum(len(m.lessons) for c in bundle.courses for m in c.modules)
    print(f"Схема OK: курсов {len(bundle.courses)}, уроков {lessons}, задач {len(tasks)} "
          f"(отдельных {len(bundle.problems)}), проектов {len(bundle.projects)}, треков собеседований {len(bundle.interview)}")
    if not run:
        return 0

    os.environ.setdefault("JUDGE_LOCAL", "true")
    from .config import get_settings

    get_settings.cache_clear()
    from .services import judge

    selected = [t for t in tasks if not only or only in t[0]]
    sem = asyncio.Semaphore(jobs)
    failures: list[str] = []
    warnings: list[str] = []

    async def check(slug: str, where: str, task) -> None:
        for lang, v in task.variants.items():
            await check_one(f"{slug} [{lang}]", where, task_record(task, lang), v.solution, v.starter)
        await check_one(slug, where, task_record(task), task.solution, task.starter)

    async def check_one(slug: str, where: str, record: dict, solution: str, starter: str) -> None:
        async with sem:
            res = await judge.execute(judge.build_job(record, solution, include_hidden=True), solution)
            if res.get("status") != "passed":
                bad = [t for t in res.get("tests", []) if not t.get("passed")]
                detail = res.get("message") or res.get("compile_output") or "\n".join(
                    f"    - {t.get('name')}: {t.get('error') or ''} ожидалось {t.get('expected')} получено {t.get('actual')}"
                    for t in bad[:5])
                failures.append(f"✗ {slug} ({where}): эталон не проходит тесты [{res.get('status')}]\n{detail}")
                return
            if starter.strip():
                res2 = await judge.execute(judge.build_job(record, starter, include_hidden=True), starter)
                if res2.get("status") == "passed":
                    warnings.append(f"! {slug} ({where}): заготовка уже проходит все тесты")
        print(f"✓ {slug}", flush=True)

    started = time.monotonic()
    await asyncio.gather(*(check(*t) for t in selected))
    for w in warnings:
        print(w)
    for f in failures:
        print(f)
    print(f"Проверено задач: {len(selected)}, ошибок: {len(failures)}, предупреждений: {len(warnings)}, "
          f"время: {time.monotonic() - started:.0f} с")
    return 1 if failures else 0


async def _seed(force: bool) -> int:
    from .db import SessionLocal
    from .services.seed import seed

    async with SessionLocal() as db:
        result = await seed(db, force=force)
    print(result)
    return 0


async def _create_admin(email: str) -> int:
    import getpass

    from sqlalchemy import select

    from .db import SessionLocal
    from .models import User
    from .security import hash_password

    email = email.strip().lower()
    async with SessionLocal() as db:
        user = (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
        if user is None:
            password = os.environ.get("ADMIN_PASSWORD") or getpass.getpass("Пароль нового администратора: ")
            if len(password) < 8:
                print("Пароль должен быть не короче 8 символов")
                return 1
            user = User(email=email, name=email.split("@")[0], password_hash=hash_password(password), role="admin")
            db.add(user)
            print(f"Создан администратор {email}")
        else:
            user.role = "admin"
            print(f"{email} теперь администратор")
        await db.commit()
    return 0


def main() -> None:
    parser = argparse.ArgumentParser(prog="python -m app.cli")
    sub = parser.add_subparsers(dest="cmd", required=True)
    v = sub.add_parser("validate-content", help="проверить YAML-контент (и прогнать эталонные решения с --run)")
    v.add_argument("--run", action="store_true", help="запустить эталонные решения через judge (локально)")
    v.add_argument("--only", help="только задачи, slug которых содержит строку")
    v.add_argument("-j", "--jobs", type=int, default=4)
    v.add_argument("--files", nargs="+", help="проверить только эти файлы (частичная проверка ссылок)")
    s = sub.add_parser("seed", help="загрузить контент в базу")
    s.add_argument("--force", action="store_true", help="перезаписать изменённые материалы версиями из файлов")
    a = sub.add_parser("create-admin", help="создать администратора или выдать права")
    a.add_argument("email")
    args = parser.parse_args()
    if args.cmd == "validate-content":
        code = asyncio.run(_validate(args.run, args.only, args.jobs, args.files))
    elif args.cmd == "seed":
        code = asyncio.run(_seed(args.force))
    else:
        code = asyncio.run(_create_admin(args.email))
    sys.exit(code)


if __name__ == "__main__":
    main()
