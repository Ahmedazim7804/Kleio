import time
from pathlib import Path


def now_ms() -> int:
    return int(time.time() * 1000)


def atomic_write(target: Path, data: bytes) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    tmp = target.with_name(f".{target.name}.tmp")
    tmp.write_bytes(data)
    tmp.replace(target)


def safe_path(base_dir: Path, rel_path: str | None) -> Path | None:
    if not rel_path:
        return None
    target = (base_dir / rel_path).resolve()
    try:
        target.relative_to(base_dir.resolve())
    except ValueError:
        return None
    return target if target.is_file() else None


def unlink_safe(base_dir: Path, rel_path: str | None) -> bool:
    target = safe_path(base_dir, rel_path)
    if target is None:
        return False
    target.unlink(missing_ok=True)
    return True
