#!/usr/bin/env python3
"""
XploreOS Linux Kernel PTY Bridge (xploreos-pty-bridge.py)

Provides a real Linux kernel PTY using Python 3 standard library only so the
authenticated Parent CLI Terminal works on immutable Fedora 45 Atomic without
compiling native C++ node-pty bindings.

Communication with the parent Node.js agent uses newline-delimited JSON
(JSON-lines) over stdin/stdout so raw UTF-8 terminal bytes and out-of-band
resize/close control frames never collide:

  Node -> Python (stdin):
    {"type":"input","data":"..."}
    {"type":"resize","cols":96,"rows":26}
    {"type":"close"}

  Python -> Node (stdout):
    {"type":"output","data":"..."}
    {"type":"exit","code":0}
"""

from __future__ import annotations

import argparse
import codecs
import errno
import fcntl
import json
import os
import pty
import select
import shlex
import signal
import struct
import sys
import tempfile
import termios
import time
from typing import Any


MIN_COLS = 20
MAX_COLS = 240
DEFAULT_COLS = 96
MIN_ROWS = 8
MAX_ROWS = 80
DEFAULT_ROWS = 26
MAX_STDIN_LINE_BYTES = 1024 * 1024


def clamp_int(value: Any, low: int, high: int, default: int) -> int:
    try:
        num = int(round(float(value)))
    except (TypeError, ValueError):
        return default
    return max(low, min(high, num))


def set_winsize(fd: int, rows: int, cols: int) -> None:
    winsize = struct.pack("HHHH", rows, cols, 0, 0)
    try:
        fcntl.ioctl(fd, termios.TIOCSWINSZ, winsize)
    except OSError:
        pass


def emit_json(payload: dict[str, Any]) -> bool:
    try:
        line = json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n"
        sys.stdout.write(line)
        sys.stdout.flush()
        return True
    except (BrokenPipeError, OSError):
        return False


def build_rcfile(mode: str, env_script: str) -> str:
    lines: list[str] = [
        "# XploreOS temporary PTY init rcfile (auto-deleted on exit)",
        'export TERM="xterm-256color"',
        'export COLORTERM="truecolor"',
        'if [ -d "/usr/lib/xploreos-agent/node_modules/.bin" ]; then',
        '  case ":${PATH}:" in',
        '    *":/usr/lib/xploreos-agent/node_modules/.bin:"*) ;;',
        '    *) export PATH="/usr/lib/xploreos-agent/node_modules/.bin:${PATH}" ;;',
        "  esac",
        "fi",
        'if [ -z "${XDG_CONFIG_HOME:-}" ] && [ -d "/var/lib/xploreos/grokbot-profile" ]; then',
        '  export XDG_CONFIG_HOME="/var/lib/xploreos/grokbot-profile"',
        "fi",
    ]

    clean_env_script = env_script.strip()
    if clean_env_script:
        quoted = shlex.quote(clean_env_script)
        lines.extend(
            [
                f"if [ -r {quoted} ]; then",
                f"  . {quoted}",
                "fi",
            ]
        )

    lines.extend(
        [
            "test-compass() {",
            "  gbot doctor --json && gbot bots list --json",
            "}",
            "restart-grokbot() {",
            "  systemctl restart xploreos-grokbot-app && systemctl is-active xploreos-grokbot-app",
            "}",
            "grokbot-logs() {",
            '  journalctl -u xploreos-grokbot-app --no-pager -n "${1:-25}"',
            "}",
        ]
    )

    if mode == "admin":
        lines.extend(
            [
                r'export PS1="\[\e[1;33m\]xploreos-admin\[\e[0m\]# "',
                "printf '\\033[1;33mXploreOS Full Admin Shell\\033[0m \u00b7 root session \u00b7 Auto-closes after 10m idle\\n'",
            ]
        )
    else:
        lines.extend(
            [
                r'export PS1="\[\e[1;36m\]xploreos-gbot\[\e[0m\]\$ "',
                "printf '\\033[1;36mXploreOS Parent CLI\\033[0m \u00b7 gbot env loaded \u00b7 Type '\\''\\033[1;32mgbot doctor\\033[0m'\\'' or tap a Quick Run button above\\n'",
            ]
        )

    fd, rc_path = tempfile.mkstemp(prefix="xploreos-pty-", suffix=".rc")
    try:
        os.chmod(rc_path, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as fh:
            fh.write("\n".join(lines) + "\n")
    except Exception:
        try:
            os.unlink(rc_path)
        except OSError:
            pass
        raise
    return rc_path


def wait_status_to_code(status: int) -> int:
    if os.WIFEXITED(status):
        return os.WEXITSTATUS(status)
    if os.WIFSIGNALED(status):
        return 128 + os.WTERMSIG(status)
    return 0


def reap_child_nonblocking(pid: int) -> int | None:
    try:
        waited_pid, status = os.waitpid(pid, os.WNOHANG)
    except ChildProcessError:
        return 0
    except OSError:
        return None
    if waited_pid == pid:
        return wait_status_to_code(status)
    return None


def signal_process_group(pgid: int, sig: int) -> bool:
    try:
        os.kill(-pgid, sig)
        return True
    except ProcessLookupError:
        return False
    except PermissionError:
        try:
            os.kill(pgid, sig)
            return True
        except OSError:
            return False
    except OSError:
        return False


def terminate_child_group(pid: int) -> int:
    code = reap_child_nonblocking(pid)
    if code is not None:
        return code

    for sig, wait_s in (
        (signal.SIGHUP, 0.25),
        (signal.SIGTERM, 0.50),
        (signal.SIGKILL, 0.50),
    ):
        signal_process_group(pid, sig)
        deadline = time.monotonic() + wait_s
        while time.monotonic() < deadline:
            code = reap_child_nonblocking(pid)
            if code is not None:
                return code
            time.sleep(0.025)

    try:
        _, status = os.waitpid(pid, 0)
        return wait_status_to_code(status)
    except OSError:
        return 0


def write_all_nonblocking(fd: int, data: bytes) -> bool:
    view = memoryview(data)
    written = 0
    total = len(view)
    while written < total:
        try:
            n = os.write(fd, view[written:])
            if n <= 0:
                return False
            written += n
        except BlockingIOError:
            try:
                _, writable, _ = select.select([], [fd], [], 0.2)
                if not writable:
                    continue
            except OSError:
                return False
        except OSError:
            return False
    return True


def parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="XploreOS Linux Kernel PTY JSON-Lines Bridge")
    parser.add_argument("--mode", choices=("gbot", "admin"), default="gbot")
    parser.add_argument("--cols", type=int, default=DEFAULT_COLS)
    parser.add_argument("--rows", type=int, default=DEFAULT_ROWS)
    parser.add_argument("--env-script", default="")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv if argv is not None else sys.argv[1:])
    mode: str = args.mode
    cols = clamp_int(args.cols, MIN_COLS, MAX_COLS, DEFAULT_COLS)
    rows = clamp_int(args.rows, MIN_ROWS, MAX_ROWS, DEFAULT_ROWS)
    env_script: str = args.env_script or ""

    stop_requested = False

    def handle_stop_signal(_signum: int, _frame: Any) -> None:
        nonlocal stop_requested
        stop_requested = True

    signal.signal(signal.SIGTERM, handle_stop_signal)
    signal.signal(signal.SIGINT, handle_stop_signal)
    signal.signal(signal.SIGHUP, handle_stop_signal)

    rcfile_path: str | None = None
    master_fd: int | None = None
    child_pid: int | None = None
    exit_code: int | None = None

    try:
        rcfile_path = build_rcfile(mode, env_script)
        master_fd, slave_fd = pty.openpty()
        set_winsize(slave_fd, rows, cols)

        pid = os.fork()
        if pid == 0:
            # Child process: detach into new session with controlling TTY and exec bash
            try:
                os.close(master_fd)
            except OSError:
                pass
            try:
                os.setsid()
                fcntl.ioctl(slave_fd, termios.TIOCSCTTY, 0)
            except OSError:
                pass

            os.dup2(slave_fd, 0)
            os.dup2(slave_fd, 1)
            os.dup2(slave_fd, 2)
            if slave_fd > 2:
                try:
                    os.close(slave_fd)
                except OSError:
                    pass

            for sig in (signal.SIGPIPE, signal.SIGINT, signal.SIGTERM, signal.SIGHUP):
                try:
                    signal.signal(sig, signal.SIG_DFL)
                except OSError:
                    pass

            os.environ["TERM"] = "xterm-256color"
            os.environ["COLORTERM"] = "truecolor"
            os.environ["COLUMNS"] = str(cols)
            os.environ["LINES"] = str(rows)
            os.environ["XPLOREOS_TERMINAL_MODE"] = mode

            bash_bin = "/bin/bash" if os.path.exists("/bin/bash") else "/usr/bin/bash"
            os.execv(bash_bin, [bash_bin, "--rcfile", rcfile_path, "-i"])
            os._exit(127)

        # Parent bridge process
        child_pid = pid
        try:
            os.close(slave_fd)
        except OSError:
            pass

        stdin_fd = sys.stdin.fileno()
        os.set_blocking(master_fd, False)
        os.set_blocking(stdin_fd, False)

        utf8_decoder = codecs.getincrementaldecoder("utf-8")(errors="replace")
        stdin_buf = bytearray()
        stdin_open = True
        master_open = True

        while not stop_requested and master_open:
            watch_fds: list[int] = [master_fd]
            if stdin_open:
                watch_fds.append(stdin_fd)

            try:
                readable, _, _ = select.select(watch_fds, [], [], 0.2)
            except InterruptedError:
                continue
            except OSError:
                break

            if master_fd in readable:
                chunk: bytes | None
                try:
                    chunk = os.read(master_fd, 4096)
                except BlockingIOError:
                    chunk = None
                except OSError as exc:
                    if exc.errno == errno.EIO:
                        master_open = False
                    else:
                        master_open = False
                    chunk = None

                if chunk == b"":
                    # EOF on PTY master
                    master_open = False
                elif chunk:
                    decoded = utf8_decoder.decode(chunk, final=False)
                    if decoded:
                        if not emit_json({"type": "output", "data": decoded}):
                            stop_requested = True
                            break

            if stdin_open and stdin_fd in readable:
                try:
                    in_chunk = os.read(stdin_fd, 4096)
                except BlockingIOError:
                    in_chunk = None
                except OSError:
                    in_chunk = b""

                if in_chunk == b"":
                    # Parent closed stdin -> tear down PTY cleanly
                    stdin_open = False
                    stop_requested = True
                    break
                if in_chunk:
                    stdin_buf.extend(in_chunk)
                    while True:
                        nl_idx = stdin_buf.find(b"\n")
                        if nl_idx < 0:
                            if len(stdin_buf) > MAX_STDIN_LINE_BYTES:
                                stdin_buf.clear()
                            break
                        raw_line = bytes(stdin_buf[:nl_idx]).strip()
                        del stdin_buf[: nl_idx + 1]
                        if not raw_line:
                            continue
                        try:
                            msg = json.loads(raw_line.decode("utf-8", errors="replace"))
                        except ValueError:
                            continue
                        if not isinstance(msg, dict):
                            continue
                        msg_type = msg.get("type")
                        if msg_type == "input":
                            data = msg.get("data")
                            if isinstance(data, str) and data:
                                if not write_all_nonblocking(master_fd, data.encode("utf-8", errors="replace")):
                                    master_open = False
                                    break
                        elif msg_type == "resize":
                            next_cols = clamp_int(msg.get("cols"), MIN_COLS, MAX_COLS, cols)
                            next_rows = clamp_int(msg.get("rows"), MIN_ROWS, MAX_ROWS, rows)
                            cols, rows = next_cols, next_rows
                            set_winsize(master_fd, rows, cols)
                            signal_process_group(child_pid, signal.SIGWINCH)
                        elif msg_type == "close":
                            stop_requested = True
                            break

            if child_pid is not None and exit_code is None:
                reaped = reap_child_nonblocking(child_pid)
                if reaped is not None:
                    exit_code = reaped
                    # Drain any remaining buffered bytes from master_fd
                    while True:
                        try:
                            tail = os.read(master_fd, 4096)
                        except OSError:
                            break
                        if not tail:
                            break
                        decoded_tail = utf8_decoder.decode(tail, final=False)
                        if decoded_tail:
                            emit_json({"type": "output", "data": decoded_tail})
                    break

        flushed = utf8_decoder.decode(b"", final=True)
        if flushed:
            emit_json({"type": "output", "data": flushed})

        if child_pid is not None:
            if exit_code is None:
                exit_code = terminate_child_group(child_pid)
    finally:
        if child_pid is not None and exit_code is None:
            exit_code = terminate_child_group(child_pid)
        if master_fd is not None:
            try:
                os.close(master_fd)
            except OSError:
                pass
        if rcfile_path is not None:
            try:
                os.unlink(rcfile_path)
            except OSError:
                pass
        emit_json({"type": "exit", "code": 0 if exit_code is None else exit_code})

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
