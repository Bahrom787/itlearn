"""The real course content must load and pass cross checks (solutions are checked by `python -m app.cli validate-content --run`)."""

from app.services.content_files import load_bundle


def test_real_content_loads():
    bundle = load_bundle()
    assert bundle.paths
