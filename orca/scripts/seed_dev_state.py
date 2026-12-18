#!/usr/bin/env python3
"""Read-only snapshot seeder for isolated `npm run dev` workbench state.

Clones durable business data (projects, repos, bot groups, bots, mailbox matters/messages/media)
from the production CodexExpressionClient data directory into an isolated dev-state directory
while strictly keeping the production directory read-only and stripping runtime locks, caches,
and background automations/polling in the isolated copy.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import time
import urllib.parse
from pathlib import Path
from typing import Any

PROFILE_ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$")
DISABLED_ENV_VALUES = {"0", "false", "off", "no"}

# Domains in profile_state_documents that carry ephemeral live runtime state or automations.
PROFILE_STATE_CLEAR_DOMAINS: dict[str, Any] = {
    "automations": [],
    "automationRuns": None,
    "workspaceSessionsByHostId": {},
    "sshPtyConsumerRecoveries": [],
    "sshRemotePtyLeases": [],
    "featureInteractionTelemetryBuckets": {},
    "mobileClientTabSelectionsByDeviceId": {},
}

# Domains deleted entirely from profile_state_documents (and profile_state_document_parts).
PROFILE_STATE_DELETE_DOMAINS = {
    "workspaceSession",
}

# Tables in orchestration.db preserved in the dev snapshot (all live orchestration runtime tables are cleared).
ORCHESTRATION_PRESERVED_TABLES = {
    "bot_groups",
    "bot_group_sidebar",
    "bot_group_messages",
    "bot_group_consensus",
    "bot_group_remote_asks_scanned",
    "orchestration_maintenance",
    "removed_orchestration_work_coverage",
    "mutation_receipt_ledger",
    "worker_dock_authority",
    "worker_dock_revision",
    "worker_dock_backfill",
}

# Runtime locks, sockets, caches, logs, and background state stripped from target_orca.
TARGET_ORCA_STRIP_ENTRIES = [
    "SingletonLock",
    "SingletonCookie",
    "SingletonSocket",
    ".profile-state-access",
    "daemon",
    "daemon-host",
    "DevToolsActivePort",
    "orca-runtime.json",
    "orcad.lock",
    "client.lock",
    "logs",
    "Crashpad",
    "hang-captures",
    "crash-reports.json",
    "Cache",
    "Code Cache",
    "GPUCache",
    "GPUPersistentCache",
    "DawnGraphiteCache",
    "DawnWebGPUCache",
    "Shared Dictionary",
    "provider-processes",
    "agent-session-runtimes",
    "acp-listing-sessions",
    "bot-look-around.json",
]

TARGET_ROOT_STRIP_ENTRIES = [
    "client.lock",
    "client.log",
]

SQLITE_SIDECAR_SUFFIXES = ("-wal", "-shm", "-journal")


def is_seed_enabled(env: dict[str, str] | None = None) -> bool:
    source_env = env if env is not None else os.environ
    raw = source_env.get("CODEX_WORKBENCH_DEV_SEED")
    if raw is None:
        return True
    return raw.strip().lower() not in DISABLED_ENV_VALUES


def default_prod_data_dir(env: dict[str, str] | None = None, platform: str | None = None) -> Path:
    source_env = env if env is not None else os.environ
    plat = platform or sys.platform
    override = source_env.get("CODEX_WORKBENCH_DEV_SEED_SOURCE")
    if override and override.strip():
        return Path(os.path.abspath(os.path.expanduser(override.strip())))
    if plat == "darwin":
        base = Path.home() / "Library" / "Application Support"
    elif plat == "win32":
        base = Path(source_env.get("APPDATA") or (Path.home() / "AppData" / "Roaming"))
    else:
        base = Path(source_env.get("XDG_CONFIG_HOME") or (Path.home() / ".config"))
    return base / "CodexExpressionClient"


def resolve_source_layout(source_path: Path) -> tuple[Path, Path]:
    """Return (source_data_root, source_orca_dir), accepting either parent root or direct orca dir."""
    resolved = source_path.resolve()
    orca_child = resolved / "orca"
    if (orca_child / "orca-profile-index.json").exists() or (orca_child / "profiles").is_dir():
        return resolved, orca_child
    if (resolved / "orca-profile-index.json").exists() or (resolved / "profiles").is_dir():
        return resolved.parent, resolved
    return resolved, orca_child


def is_inside(parent: Path, child: Path) -> bool:
    p_str = str(parent.resolve())
    c_str = str(child.resolve())
    if sys.platform in ("darwin", "win32"):
        p_str = p_str.lower()
        c_str = c_str.lower()
    try:
        Path(c_str).relative_to(Path(p_str))
        return True
    except ValueError:
        return False


def is_pid_alive(pid: int) -> bool:
    if pid <= 0:
        return False
    try:
        os.kill(pid, 0)
        return True
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    except OSError:
        return False


def detect_active_instance(target_orca: Path) -> tuple[int, str] | None:
    """Detect whether another live dev workbench process currently holds target_orca."""
    singleton_lock = target_orca / "SingletonLock"
    if singleton_lock.is_symlink():
        try:
            link_target = os.readlink(singleton_lock)
        except OSError:
            link_target = ""
        match = re.search(r"-(\d+)$", link_target)
        if match:
            pid = int(match.group(1))
            if is_pid_alive(pid):
                return pid, "SingletonLock"

    for lock_name in ("orcad.lock", "orca-runtime.json"):
        lock_file = target_orca / lock_name
        if not lock_file.is_file():
            continue
        try:
            data = json.loads(lock_file.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        pid = data.get("pid") if isinstance(data, dict) else None
        if isinstance(pid, int) and not isinstance(pid, bool) and is_pid_alive(pid):
            return pid, lock_name

    return None


def remove_path(path: Path) -> None:
    if path.is_symlink() or path.is_file():
        try:
            path.unlink()
        except FileNotFoundError:
            pass
    elif path.is_dir():
        shutil.rmtree(path, ignore_errors=False)


def remove_sqlite_with_sidecars(db_path: Path) -> None:
    remove_path(db_path)
    for suffix in SQLITE_SIDECAR_SUFFIXES:
        remove_path(Path(f"{db_path}{suffix}"))


def backup_sqlite_readonly(
    src_db: Path,
    dst_db: Path,
    *,
    source_live: bool = False,
) -> None:
    """Create a consistent SQLite backup without ever writing to or mutating the source directory.

    When the source workbench is live and holds an initialized `-shm` WAL-index, uses SQLite's
    online read-only URI (`mode=ro&immutable=0`) + `Connection.backup()` for an atomic snapshot.
    When the source is quiescent (or lacks `-shm`), copies the database + sidecars read-only into
    a private temp directory before running `Connection.backup()` so SQLite never creates `-wal`/
    `-shm` files or runs WAL recovery writes inside the source directory.
    """
    dst_db.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    remove_sqlite_with_sidecars(dst_db)

    wal_file = Path(f"{src_db}-wal")
    shm_file = Path(f"{src_db}-shm")
    rollback = _is_rollback_journal(src_db)
    use_online_ro = (source_live and shm_file.is_file()) or (rollback and not wal_file.exists() and not shm_file.exists())

    def _backup_via_staging() -> None:
        with tempfile.TemporaryDirectory(prefix="codex-dev-seed-db-") as tmp:
            tmp_dir = Path(tmp)
            staged_db = tmp_dir / src_db.name
            shutil.copy2(src_db, staged_db)
            for suffix in SQLITE_SIDECAR_SUFFIXES:
                sidecar = Path(f"{src_db}{suffix}")
                if sidecar.is_file():
                    shutil.copy2(sidecar, tmp_dir / sidecar.name)
            src_conn = sqlite3.connect(str(staged_db), timeout=5.0)
            try:
                dst_conn = sqlite3.connect(str(dst_db))
                try:
                    src_conn.backup(dst_conn)
                finally:
                    dst_conn.close()
            finally:
                src_conn.close()

    if use_online_ro:
        uri = f"file:{urllib.parse.quote(str(src_db))}?mode=ro&immutable=0"
        try:
            src_conn = sqlite3.connect(uri, uri=True, timeout=5.0)
            try:
                dst_conn = sqlite3.connect(str(dst_db))
                try:
                    src_conn.backup(dst_conn)
                finally:
                    dst_conn.close()
            finally:
                src_conn.close()
        except sqlite3.OperationalError:
            remove_sqlite_with_sidecars(dst_db)
            _backup_via_staging()
    else:
        _backup_via_staging()

    try:
        os.chmod(dst_db, 0o600)
    except OSError:
        pass


def _is_rollback_journal(db_path: Path) -> bool:
    """Return True if SQLite header indicates rollback journal (not WAL mode bytes 18-19 == 2,2)."""
    try:
        with db_path.open("rb") as fh:
            header = fh.read(20)
        return len(header) >= 20 and not (header[18] == 2 and header[19] == 2)
    except OSError:
        return False


def build_path_replacements(
    source_data_root: Path,
    source_orca: Path,
    target_root: Path,
    target_orca: Path,
    raw_source: Path | None = None,
) -> list[tuple[str, str]]:
    pairs: list[tuple[str, str]] = []
    seen: set[str] = set()

    def _add(old: str, new: str) -> None:
        if old and old != new and old not in seen:
            seen.add(old)
            pairs.append((old, new))
        # On macOS, /tmp and /var are symlinks to /private/tmp and /private/var.
        if sys.platform == "darwin" and old.startswith(("/private/tmp/", "/private/var/")):
            alias = old[len("/private"):]
            if alias and alias != new and alias not in seen:
                seen.add(alias)
                pairs.append((alias, new))

    t_orca = str(target_orca.resolve())
    t_root = str(target_root.resolve())
    _add(str(source_orca.resolve()), t_orca)
    _add(str(source_orca), t_orca)
    _add(str(source_data_root.resolve()), t_root)
    _add(str(source_data_root), t_root)
    if raw_source is not None:
        raw_str = os.path.abspath(os.path.expanduser(str(raw_source)))
        if raw_str.endswith(os.sep + "orca"):
            _add(raw_str, t_orca)
            _add(os.path.dirname(raw_str), t_root)
        else:
            _add(os.path.join(raw_str, "orca"), t_orca)
            _add(raw_str, t_root)

    # Longest prefix first so .../orca matches before its parent directory.
    pairs.sort(key=lambda item: len(item[0]), reverse=True)
    return pairs


def remap_string(text: str, replacements: list[tuple[str, str]]) -> tuple[str, int]:
    count = 0
    current = text
    for old, new in replacements:
        if old in current:
            occurrences = current.count(old)
            current = current.replace(old, new)
            count += occurrences
    return current, count


def remap_json_value(value: Any, replacements: list[tuple[str, str]]) -> tuple[Any, int]:
    if isinstance(value, str):
        return remap_string(value, replacements)
    if isinstance(value, list):
        total = 0
        out = []
        for item in value:
            new_item, c = remap_json_value(item, replacements)
            out.append(new_item)
            total += c
        return out, total
    if isinstance(value, dict):
        total = 0
        out_dict = {}
        for k, v in value.items():
            new_k = k
            if isinstance(k, str):
                new_k, kc = remap_string(k, replacements)
                total += kc
            new_v, vc = remap_json_value(v, replacements)
            total += vc
            out_dict[new_k] = new_v
        return out_dict, total
    return value, 0


def clone_directory(
    src_dir: Path,
    dst_dir: Path,
    replacements: list[tuple[str, str]],
) -> tuple[bool, int]:
    """Clone directory using macOS APFS CoW (`cp -cR`) with fallback, remapping internal symlinks."""
    if not src_dir.is_dir():
        return False, 0
    if dst_dir.exists() or dst_dir.is_symlink():
        remove_path(dst_dir)
    dst_dir.parent.mkdir(parents=True, exist_ok=True, mode=0o700)

    cloned = False
    if sys.platform == "darwin":
        res = subprocess.run(
            ["cp", "-cR", str(src_dir), str(dst_dir)],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            check=False,
        )
        if res.returncode == 0:
            cloned = True
        else:
            if dst_dir.exists() or dst_dir.is_symlink():
                remove_path(dst_dir)

    if not cloned:
        shutil.copytree(src_dir, dst_dir, symlinks=True)

    remapped_symlinks = 0
    for root_str, dir_names, file_names in os.walk(dst_dir, followlinks=False):
        root_path = Path(root_str)
        for name in list(dir_names) + list(file_names):
            entry = root_path / name
            if not entry.is_symlink():
                continue
            try:
                target = os.readlink(entry)
            except OSError:
                continue
            new_target, count = remap_string(target, replacements)
            if count > 0 and new_target != target:
                entry.unlink()
                os.symlink(new_target, entry)
                remapped_symlinks += 1

    return True, remapped_symlinks


def copy_json_sanitized(
    src_file: Path,
    dst_file: Path,
    replacements: list[tuple[str, str]],
    transform: Any = None,
) -> int:
    if not src_file.is_file():
        return 0
    data = json.loads(src_file.read_text(encoding="utf-8"))
    if transform is not None:
        data = transform(data)
    data, remapped = remap_json_value(data, replacements)
    dst_file.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    dst_file.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    try:
        os.chmod(dst_file, 0o600)
    except OSError:
        pass
    return remapped


def sanitize_bot_record(bot: Any) -> Any:
    if not isinstance(bot, dict):
        return bot
    updated = dict(bot)

    look_around = updated.get("lookAround")
    look_dict = dict(look_around) if isinstance(look_around, dict) else {}
    new_look: dict[str, Any] = {
        "on": False,
        "every": look_dict.get("every", "every-4h"),
        "weekdaysOnly": bool(look_dict.get("weekdaysOnly", True)),
        "focus": look_dict.get("focus", "") if isinstance(look_dict.get("focus", ""), str) else "",
    }
    if isinstance(look_dict.get("since"), (int, float)):
        new_look["since"] = look_dict["since"]
    updated["lookAround"] = new_look

    tidy_up = updated.get("tidyUp")
    tidy_dict = dict(tidy_up) if isinstance(tidy_up, dict) else {}
    new_tidy: dict[str, Any] = {
        "on": False,
        "every": tidy_dict.get("every", "night"),
    }
    if isinstance(tidy_dict.get("since"), (int, float)):
        new_tidy["since"] = tidy_dict["since"]
    updated["tidyUp"] = new_tidy

    return updated


def sha256_text(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def sanitize_profile_state_db(
    db_path: Path,
    replacements: list[tuple[str, str]],
) -> dict[str, int]:
    stats = {
        "projects": 0,
        "bots": 0,
        "folderWorkspaces": 0,
        "remappedPaths": 0,
    }
    conn = sqlite3.connect(str(db_path))
    try:
        tables = {
            row[0]
            for row in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
        }
        doc_domains: set[str] = set()
        modified_doc_domains: set[str] = set()
        if "profile_state_documents" in tables:
            doc_cols = {
                row[1]
                for row in conn.execute("PRAGMA table_info('profile_state_documents')").fetchall()
            }
            has_doc_hash = "content_hash" in doc_cols

            def _update_doc(domain_name: str, new_payload: str) -> None:
                modified_doc_domains.add(domain_name)
                if has_doc_hash:
                    conn.execute(
                        "UPDATE profile_state_documents SET payload = ?, content_hash = ? WHERE domain = ?",
                        (new_payload, sha256_text(new_payload), domain_name),
                    )
                else:
                    conn.execute(
                        "UPDATE profile_state_documents SET payload = ? WHERE domain = ?",
                        (new_payload, domain_name),
                    )

            rows = conn.execute("SELECT domain, payload FROM profile_state_documents").fetchall()
            for domain, payload in rows:
                if domain in PROFILE_STATE_DELETE_DOMAINS:
                    conn.execute("DELETE FROM profile_state_documents WHERE domain = ?", (domain,))
                    continue

                doc_domains.add(domain)

                if domain in PROFILE_STATE_CLEAR_DOMAINS:
                    cleared = json.dumps(PROFILE_STATE_CLEAR_DOMAINS[domain], ensure_ascii=False)
                    if cleared != payload:
                        _update_doc(domain, cleared)
                    continue

                try:
                    parsed = json.loads(payload)
                except ValueError:
                    new_payload, remapped = remap_string(payload, replacements)
                    if remapped:
                        stats["remappedPaths"] += remapped
                        _update_doc(domain, new_payload)
                    continue

                changed = False
                if domain == "bots" and isinstance(parsed, list):
                    parsed = [sanitize_bot_record(b) for b in parsed]
                    stats["bots"] = len(parsed)
                    changed = True
                elif domain == "settings" and isinstance(parsed, dict):
                    if "aiVaultSearch" in parsed:
                        parsed = dict(parsed)
                        parsed.pop("aiVaultSearch", None)
                        changed = True
                elif domain == "projects" and isinstance(parsed, list):
                    stats["projects"] = len(parsed)
                elif domain == "folderWorkspaces" and isinstance(parsed, list):
                    stats["folderWorkspaces"] = len(parsed)

                remapped_obj, remapped = remap_json_value(parsed, replacements)
                if remapped > 0:
                    stats["remappedPaths"] += remapped
                    changed = True

                if changed:
                    new_payload = json.dumps(remapped_obj, ensure_ascii=False, separators=(",", ":"))
                    _update_doc(domain, new_payload)

        if "profile_state_document_parts" in tables:
            domains_to_drop_parts = set(PROFILE_STATE_DELETE_DOMAINS) | modified_doc_domains
            for domain in domains_to_drop_parts:
                conn.execute("DELETE FROM profile_state_document_parts WHERE domain = ?", (domain,))
            if "profile_state_document_parts_meta" in tables:
                for domain in domains_to_drop_parts:
                    conn.execute(
                        "DELETE FROM profile_state_document_parts_meta WHERE domain = ?",
                        (domain,),
                    )
            cols = {
                row[1]
                for row in conn.execute("PRAGMA table_info('profile_state_document_parts')").fetchall()
            }
            has_part_hash = "content_hash" in cols
            if "payload" in cols:
                part_rows = conn.execute(
                    "SELECT rowid, domain, payload FROM profile_state_document_parts"
                ).fetchall()
                remapped_part_domains: set[str] = set()
                for rowid, domain, payload in part_rows:
                    if not isinstance(payload, str):
                        continue
                    try:
                        parsed = json.loads(payload)
                        remapped_obj, remapped = remap_json_value(parsed, replacements)
                        if remapped > 0:
                            stats["remappedPaths"] += remapped
                            new_payload = json.dumps(remapped_obj, ensure_ascii=False, separators=(",", ":"))
                            remapped_part_domains.add(domain)
                            if has_part_hash:
                                conn.execute(
                                    "UPDATE profile_state_document_parts SET payload = ?, content_hash = ? WHERE rowid = ?",
                                    (new_payload, sha256_text(new_payload), rowid),
                                )
                            else:
                                conn.execute(
                                    "UPDATE profile_state_document_parts SET payload = ? WHERE rowid = ?",
                                    (new_payload, rowid),
                                )
                    except ValueError:
                        new_payload, remapped = remap_string(payload, replacements)
                        if remapped > 0:
                            stats["remappedPaths"] += remapped
                            remapped_part_domains.add(domain)
                            if has_part_hash:
                                conn.execute(
                                    "UPDATE profile_state_document_parts SET payload = ?, content_hash = ? WHERE rowid = ?",
                                    (new_payload, sha256_text(new_payload), rowid),
                                )
                            else:
                                conn.execute(
                                    "UPDATE profile_state_document_parts SET payload = ? WHERE rowid = ?",
                                    (new_payload, rowid),
                                )
                # If a remapped split domain also has a full document row, drop parts so document is authoritative.
                for domain in remapped_part_domains & doc_domains:
                    conn.execute("DELETE FROM profile_state_document_parts WHERE domain = ?", (domain,))
                    if "profile_state_document_parts_meta" in tables:
                        conn.execute(
                            "DELETE FROM profile_state_document_parts_meta WHERE domain = ?",
                            (domain,),
                        )

        if "profile_state_automation_runs" in tables:
            conn.execute("DELETE FROM profile_state_automation_runs")
        if "profile_state_automation_runs_meta" in tables:
            conn.execute(
                """INSERT INTO profile_state_automation_runs_meta
                   (domain, presence, domain_version, revision, updated_at, content_hash)
                   VALUES ('automationRuns', 'document', 1, 0, 0, '')
                   ON CONFLICT(domain) DO UPDATE SET
                     presence = 'document',
                     domain_version = 1,
                     revision = 0,
                     updated_at = 0,
                     content_hash = ''"""
            )

        conn.commit()
    finally:
        conn.close()
    return stats


def sanitize_matter_collection_db(
    db_path: Path,
    replacements: list[tuple[str, str]],
) -> dict[str, int]:
    stats = {
        "matters": 0,
        "messages": 0,
        "sources": 0,
        "remappedPaths": 0,
    }
    conn = sqlite3.connect(str(db_path))
    try:
        tables = {
            row[0]
            for row in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
        }
        if "collection_config" in tables:
            rows = conn.execute("SELECT rowid, payload FROM collection_config").fetchall()
            for rowid, payload in rows:
                try:
                    cfg = json.loads(payload)
                except ValueError:
                    continue
                if isinstance(cfg, dict):
                    cfg["enabled"] = False
                    if isinstance(cfg.get("sources"), list):
                        stats["sources"] = len(cfg["sources"])
                    cfg, remapped = remap_json_value(cfg, replacements)
                    stats["remappedPaths"] += remapped
                    conn.execute(
                        "UPDATE collection_config SET payload = ? WHERE rowid = ?",
                        (json.dumps(cfg, ensure_ascii=False), rowid),
                    )

        if "collection_message_retries" in tables:
            conn.execute("DELETE FROM collection_message_retries")

        for tbl in ("collection_messages", "collection_matters"):
            if tbl not in tables:
                continue
            rows = conn.execute(f'SELECT rowid, payload FROM "{tbl}"').fetchall()
            for rowid, payload in rows:
                if not isinstance(payload, str):
                    continue
                if not any(old in payload for old, _ in replacements):
                    continue
                try:
                    parsed = json.loads(payload)
                    remapped_obj, remapped = remap_json_value(parsed, replacements)
                    if remapped > 0:
                        stats["remappedPaths"] += remapped
                        conn.execute(
                            f'UPDATE "{tbl}" SET payload = ? WHERE rowid = ?',
                            (json.dumps(remapped_obj, ensure_ascii=False), rowid),
                        )
                except ValueError:
                    new_payload, remapped = remap_string(payload, replacements)
                    if remapped > 0:
                        stats["remappedPaths"] += remapped
                        conn.execute(
                            f'UPDATE "{tbl}" SET payload = ? WHERE rowid = ?',
                            (new_payload, rowid),
                        )

        if "collection_matters" in tables:
            matters = 0
            for (payload,) in conn.execute("SELECT payload FROM collection_matters").fetchall():
                try:
                    item = json.loads(payload)
                    if isinstance(item, dict) and not item.get("mergedInto") and not item.get("deletedAt"):
                        matters += 1
                except ValueError:
                    matters += 1
            stats["matters"] = matters

        if "collection_messages" in tables:
            stats["messages"] = int(
                conn.execute("SELECT COUNT(*) FROM collection_messages").fetchone()[0]
            )

        conn.commit()
    finally:
        conn.close()
    return stats


def sanitize_orchestration_db(
    db_path: Path,
    replacements: list[tuple[str, str]],
) -> dict[str, int]:
    stats = {
        "groups": 0,
        "clearedTables": 0,
        "remappedPaths": 0,
    }
    conn = sqlite3.connect(str(db_path))
    try:
        tables = [
            row[0]
            for row in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
        ]
        for tbl in tables:
            if tbl == "sqlite_sequence" or tbl.startswith("sqlite_"):
                continue
            if tbl in ORCHESTRATION_PRESERVED_TABLES:
                continue
            conn.execute(f'DELETE FROM "{tbl}"')
            stats["clearedTables"] += 1

        for tbl in ("bot_groups", "bot_group_messages", "bot_group_consensus"):
            if tbl not in tables:
                continue
            cols = [row[1] for row in conn.execute(f'PRAGMA table_info("{tbl}")').fetchall()]
            if "record" not in cols:
                continue
            for rowid, record in conn.execute(f'SELECT rowid, record FROM "{tbl}"').fetchall():
                if not isinstance(record, str) or not any(old in record for old, _ in replacements):
                    continue
                try:
                    parsed = json.loads(record)
                    remapped_obj, remapped = remap_json_value(parsed, replacements)
                    if remapped > 0:
                        stats["remappedPaths"] += remapped
                        conn.execute(
                            f'UPDATE "{tbl}" SET record = ? WHERE rowid = ?',
                            (json.dumps(remapped_obj, ensure_ascii=False), rowid),
                        )
                except ValueError:
                    new_record, remapped = remap_string(record, replacements)
                    if remapped > 0:
                        stats["remappedPaths"] += remapped
                        conn.execute(
                            f'UPDATE "{tbl}" SET record = ? WHERE rowid = ?',
                            (new_record, rowid),
                        )

        if "bot_groups" in tables:
            stats["groups"] = int(conn.execute("SELECT COUNT(*) FROM bot_groups").fetchone()[0])

        conn.commit()
    finally:
        conn.close()
    return stats


def _table_key_columns(conn: sqlite3.Connection, tbl: str) -> list[str]:
    """Return ['rowid'] for ordinary tables, or primary-key columns for WITHOUT ROWID tables."""
    try:
        conn.execute(f'SELECT rowid FROM "{tbl}" LIMIT 0')
        return ["rowid"]
    except sqlite3.OperationalError:
        cols = conn.execute(f'PRAGMA table_info("{tbl}")').fetchall()
        pk_cols = [c[1] for c in sorted((c for c in cols if c[5] > 0), key=lambda c: c[5])]
        return pk_cols


def sanitize_generic_text_db(db_path: Path, replacements: list[tuple[str, str]]) -> int:
    """Remap source paths in any TEXT columns of auxiliary SQLite DBs (e.g. bot-items.sqlite)."""
    remapped_total = 0
    conn = sqlite3.connect(str(db_path))
    try:
        tables = [
            row[0]
            for row in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
        ]
        for tbl in tables:
            if tbl.startswith("sqlite_"):
                continue
            cols = conn.execute(f'PRAGMA table_info("{tbl}")').fetchall()
            text_cols = [c[1] for c in cols if not c[2] or "TEXT" in str(c[2]).upper() or "CHAR" in str(c[2]).upper()]
            if not text_cols:
                continue
            key_cols = _table_key_columns(conn, tbl)
            if not key_cols:
                continue
            key_select = ", ".join(f'"{c}"' if c != "rowid" else "rowid" for c in key_cols)
            col_list = ", ".join(f'"{c}"' for c in text_cols)
            rows = conn.execute(f'SELECT {key_select}, {col_list} FROM "{tbl}"').fetchall()
            key_len = len(key_cols)
            where_clause = " AND ".join(
                (f'"{c}" = ?' if c != "rowid" else "rowid = ?") for c in key_cols
            )
            for row in rows:
                key_vals = row[:key_len]
                updates: dict[str, str] = {}
                for idx, col_name in enumerate(text_cols):
                    val = row[key_len + idx]
                    if not isinstance(val, str) or not any(old in val for old, _ in replacements):
                        continue
                    try:
                        parsed = json.loads(val)
                        remapped_obj, c = remap_json_value(parsed, replacements)
                        if c > 0:
                            updates[col_name] = json.dumps(remapped_obj, ensure_ascii=False)
                            remapped_total += c
                    except ValueError:
                        new_val, c = remap_string(val, replacements)
                        if c > 0:
                            updates[col_name] = new_val
                            remapped_total += c
                if updates:
                    set_clause = ", ".join(f'"{c}" = ?' for c in updates.keys())
                    conn.execute(
                        f'UPDATE "{tbl}" SET {set_clause} WHERE {where_clause}',
                        (*updates.values(), *key_vals),
                    )
        conn.commit()
    finally:
        conn.close()
    return remapped_total


def strip_runtime_artifacts(target_root: Path, target_orca: Path) -> int:
    removed = 0
    for name in TARGET_ROOT_STRIP_ENTRIES:
        p = target_root / name
        if p.exists() or p.is_symlink():
            remove_path(p)
            removed += 1

    if target_orca.is_dir():
        for name in TARGET_ORCA_STRIP_ENTRIES:
            p = target_orca / name
            if p.exists() or p.is_symlink():
                remove_path(p)
                removed += 1
        for sock in target_orca.glob("o-*.sock"):
            remove_path(sock)
            removed += 1
    return removed


def sanitize_profile_index(index_data: Any) -> Any:
    if not isinstance(index_data, dict):
        return index_data
    out = dict(index_data)
    profiles = out.get("profiles")
    if isinstance(profiles, list):
        sanitized_profiles = []
        for prof in profiles:
            if not isinstance(prof, dict):
                continue
            item = dict(prof)
            item["kind"] = "local"
            item.pop("cloud", None)
            sanitized_profiles.append(item)
        out["profiles"] = sanitized_profiles
    return out


def seed_dev_state(
    source_path: Path,
    target_root: Path,
) -> dict[str, Any]:
    started = time.monotonic()
    target_root = target_root.resolve()
    target_orca = target_root / "orca"
    source_data_root, source_orca = resolve_source_layout(source_path)

    if is_inside(source_data_root, target_root) or is_inside(target_root, source_data_root):
        raise ValueError(f"源目录与目标目录不能重叠: source={source_data_root}, target={target_root}")
    if is_inside(source_orca, target_orca) or is_inside(target_orca, source_orca):
        raise ValueError(f"源 orca 目录与目标 orca 目录不能重叠: source={source_orca}, target={target_orca}")

    active = detect_active_instance(target_orca)
    if active is not None:
        pid, lock_source = active
        return {
            "status": "skipped_locked",
            "pid": pid,
            "lockSource": lock_source,
            "sourceDir": str(source_data_root),
            "targetDir": str(target_root),
            "elapsedMs": int((time.monotonic() - started) * 1000),
            "message": f"[dev-seed] 检测到目标目录已有运行中的 dev 实例 (PID {pid}, {lock_source})，跳过快照刷新",
        }

    if not ((source_orca / "orca-profile-index.json").is_file() or (source_orca / "profiles").is_dir()):
        return {
            "status": "skipped_no_source",
            "sourceDir": str(source_data_root),
            "targetDir": str(target_root),
            "elapsedMs": int((time.monotonic() - started) * 1000),
            "message": f"[dev-seed] 未找到正式工作台数据 ({source_orca})，跳过快照同步，以空白隔离模式启动",
        }

    target_root.mkdir(parents=True, exist_ok=True, mode=0o700)
    target_orca.mkdir(parents=True, exist_ok=True, mode=0o700)

    source_live = detect_active_instance(source_orca) is not None
    replacements = build_path_replacements(
        source_data_root, source_orca, target_root, target_orca, raw_source=source_path
    )
    stripped_count = strip_runtime_artifacts(target_root, target_orca)

    remapped_paths = 0
    remapped_symlinks = 0
    totals = {
        "profiles": 0,
        "projects": 0,
        "groups": 0,
        "bots": 0,
        "folderWorkspaces": 0,
        "matters": 0,
        "messages": 0,
        "mailboxSources": 0,
    }

    # 1. Profile index & per-profile databases/media
    profile_ids: list[str] = []
    index_src = source_orca / "orca-profile-index.json"
    if index_src.is_file():
        index_raw = json.loads(index_src.read_text(encoding="utf-8"))
        for entry in index_raw.get("profiles") or []:
            pid = entry.get("id") if isinstance(entry, dict) else None
            if isinstance(pid, str) and PROFILE_ID_RE.match(pid):
                profile_ids.append(pid)
        remapped_paths += copy_json_sanitized(
            index_src,
            target_orca / "orca-profile-index.json",
            replacements,
            transform=sanitize_profile_index,
        )
    elif (source_orca / "profiles").is_dir():
        for entry in sorted((source_orca / "profiles").iterdir()):
            if entry.is_dir() and PROFILE_ID_RE.match(entry.name):
                profile_ids.append(entry.name)

    for profile_id in profile_ids:
        src_profile = source_orca / "profiles" / profile_id
        if not src_profile.is_dir():
            continue
        dst_profile = target_orca / "profiles" / profile_id
        dst_profile.mkdir(parents=True, exist_ok=True, mode=0o700)
        totals["profiles"] += 1

        # Remove stale cloud session / backup rings in target profile
        remove_path(dst_profile / "account-session.json.enc")
        for stale_bak in dst_profile.glob("profile-state.db.backup.*"):
            remove_path(stale_bak)

        # profile-state.db
        src_pstate = src_profile / "profile-state.db"
        if src_pstate.is_file():
            dst_pstate = dst_profile / "profile-state.db"
            backup_sqlite_readonly(src_pstate, dst_pstate, source_live=source_live)
            p_stats = sanitize_profile_state_db(dst_pstate, replacements)
            totals["projects"] += p_stats["projects"]
            totals["bots"] += p_stats["bots"]
            totals["folderWorkspaces"] += p_stats["folderWorkspaces"]
            remapped_paths += p_stats["remappedPaths"]

        src_authority = src_profile / "profile-state.db.authority"
        if src_authority.is_file():
            shutil.copy2(src_authority, dst_profile / "profile-state.db.authority")

        # matter-collection.sqlite
        src_matter = src_profile / "matter-collection.sqlite"
        if src_matter.is_file():
            dst_matter = dst_profile / "matter-collection.sqlite"
            backup_sqlite_readonly(src_matter, dst_matter, source_live=source_live)
            m_stats = sanitize_matter_collection_db(dst_matter, replacements)
            totals["matters"] += m_stats["matters"]
            totals["messages"] += m_stats["messages"]
            totals["mailboxSources"] += m_stats["sources"]
            remapped_paths += m_stats["remappedPaths"]

        # matter-collection-bootstrap.json (force enabled=false)
        src_bootstrap = src_profile / "matter-collection-bootstrap.json"
        if src_bootstrap.is_file():
            def _disable_bootstrap(obj: Any) -> Any:
                if isinstance(obj, dict):
                    copied = dict(obj)
                    copied["enabled"] = False
                    return copied
                return obj

            remapped_paths += copy_json_sanitized(
                src_bootstrap,
                dst_profile / "matter-collection-bootstrap.json",
                replacements,
                transform=_disable_bootstrap,
            )

        # matter-media/ and matter-files/
        for media_dir_name in ("matter-media", "matter-files"):
            _, syms = clone_directory(
                src_profile / media_dir_name,
                dst_profile / media_dir_name,
                replacements,
            )
            remapped_symlinks += syms

        # Small durable profile JSON files
        for small_json in ("orca-secret-protection.json", "artifact-shares.json"):
            remapped_paths += copy_json_sanitized(
                src_profile / small_json,
                dst_profile / small_json,
                replacements,
            )

    # 2. Top-level orca/ databases: orchestration.db (groups only), bot-items, bot-work, model catalog
    src_orch = source_orca / "orchestration.db"
    if src_orch.is_file():
        dst_orch = target_orca / "orchestration.db"
        backup_sqlite_readonly(src_orch, dst_orch, source_live=source_live)
        o_stats = sanitize_orchestration_db(dst_orch, replacements)
        totals["groups"] += o_stats["groups"]
        remapped_paths += o_stats["remappedPaths"]

    for aux_db_name, should_remap in (
        ("bot-items.sqlite", True),
        ("bot-work.sqlite", True),
        ("agent-model-catalog.db", False),
    ):
        src_aux = source_orca / aux_db_name
        if src_aux.is_file():
            dst_aux = target_orca / aux_db_name
            backup_sqlite_readonly(src_aux, dst_aux, source_live=source_live)
            if should_remap:
                remapped_paths += sanitize_generic_text_db(dst_aux, replacements)

    # 3. Bot workspace folders & linked skills (APFS clone + symlink remapping)
    for dir_name in ("bots", "bot-linked-skills"):
        _, syms = clone_directory(
            source_orca / dir_name,
            target_orca / dir_name,
            replacements,
        )
        remapped_symlinks += syms

    # 4. Small top-level config JSONs
    for cfg_name in (
        "codex-hook-trust.json",
        "codex-project-trust-created.json",
        "codex-pane-accounts.json",
    ):
        remapped_paths += copy_json_sanitized(
            source_orca / cfg_name,
            target_orca / cfg_name,
            replacements,
        )

    elapsed_ms = int((time.monotonic() - started) * 1000)
    receipt = {
        "version": 1,
        "status": "seeded",
        "sourceDir": str(source_data_root),
        "sourceOrcaDir": str(source_orca),
        "targetDir": str(target_root),
        "targetOrcaDir": str(target_orca),
        "seededAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "counts": totals,
        "remappedPaths": remapped_paths,
        "remappedSymlinks": remapped_symlinks,
        "strippedRuntimeEntries": stripped_count,
        "elapsedMs": elapsed_ms,
    }
    receipt_path = target_orca / "codex-dev-seed.json"
    receipt_path.write_text(json.dumps(receipt, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    try:
        os.chmod(receipt_path, 0o600)
    except OSError:
        pass

    elapsed_s = elapsed_ms / 1000.0
    receipt["message"] = (
        f"[dev-seed] 已从正式工作台同步只读快照：{totals['projects']} 个项目、"
        f"{totals['groups']} 个群组、{totals['bots']} 个 Bot、"
        f"{totals['matters']} 条邮箱事项 / {totals['messages']} 条消息"
        f"（已禁用定时巡查与后台轮询，耗时 {elapsed_s:.2f}s）"
    )
    return receipt


def parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Clone production CodexExpressionClient snapshot to dev-state")
    parser.add_argument("--source", type=Path, default=None, help="Source data directory (defaults to production)")
    parser.add_argument("--target", type=Path, required=True, help="Isolated target dev-state directory")
    parser.add_argument("--json", action="store_true", help="Print structured JSON result")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv if argv is not None else sys.argv[1:])
    if not is_seed_enabled():
        payload = {
            "status": "skipped_disabled",
            "targetDir": str(args.target.resolve()),
            "message": "[dev-seed] CODEX_WORKBENCH_DEV_SEED=0，跳过快照同步，以空白隔离模式启动",
        }
        print(json.dumps(payload, ensure_ascii=False) if args.json else payload["message"])
        return 0

    source = Path(os.path.abspath(os.path.expanduser(str(args.source)))) if args.source is not None else default_prod_data_dir()
    result = seed_dev_state(source, args.target)
    if args.json:
        print(json.dumps(result, ensure_ascii=False))
    else:
        print(result["message"])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
