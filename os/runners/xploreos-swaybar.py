#!/usr/bin/env python3
"""
XploreOS Native Swaybar Status Generator (4-Theme Telemetry Bar)

Implements the Swaybar / i3bar JSON protocol v1 with click_events enabled.
Displayed on Workspace 2+ while native Wayland/Flatpak/retro apps run so
Home (F12), Today progress, Coins, Time Left, active Dictation HUD, Battery,
and Clock stay persistently visible and clickable across all 4 visual themes
(Obsidian, Toybox Pop, Fieldcraft Atlas, and Maker Bench).
"""

import http.client
import json
import os
import signal
import socket
import struct
import subprocess
import sys
import threading
import time
from pathlib import Path
from urllib.parse import urlparse

AGENT_BASE = os.environ.get("XPLOREOS_AGENT_URL", "http://127.0.0.1:4000").rstrip("/")
BAR_ID = "xploreos-native-bar"
FAST_POLL_SEC = 1.5
SLOW_POLL_SEC = 5.0
IDLE_WS1_FALLBACK_POLL_SEC = 30.0
HTTP_TIMEOUT_SEC = 1.0
SWAY_IPC_MAGIC = b"i3-ipc"
SWAY_IPC_HEADER_SIZE = 14
SWAY_IPC_GET_WORKSPACES = 1
SWAY_IPC_SUBSCRIBE = 2
SWAY_IPC_EVENT_WORKSPACE = 0x80000000

_WORKSPACE_LOCK = threading.Lock()
_WORKSPACE_STATE: dict[str, object] = {"num": 1, "ipc_connected": False}
_IPC_READY_EVENT = threading.Event()

# Default Obsidian Palette Tokens (preserved for backwards compatibility)
BG_SURFACE = "#141922"
BG_ELEVATED = "#1C2330"
BG_CYAN_TINT = "#0E2A38"
BG_AMBER_TINT = "#2D210B"
BG_EMERALD_TINT = "#0D2920"
BG_CRIMSON_TINT = "#331217"

BORDER_HAIRLINE = "#2A3342"
TEXT_PRIMARY = "#F3F4F6"
TEXT_MUTED = "#9CA3AF"
SEMANTIC_OK = "#10B981"
SEMANTIC_WARN = "#F59E0B"
SEMANTIC_CYAN = "#38BDF8"
SEMANTIC_STOP = "#EF4444"

# 5-Theme Native Swaybar Palettes (Obsidian, XploreOS Logo Glass, Toybox Pop, Fieldcraft Atlas, Maker Bench)
THEME_PALETTES: dict[str, dict[str, object]] = {
    "xplore": {
        "bg_surface": "#10161F",
        "bg_elevated": "#161F2C",
        "bg_home": "#122232",
        "text_home": "#E0F2FE",
        "border_home": "#38BDF8",
        "bg_today": "#0E2536",
        "text_today": "#7DD3FC",
        "bg_today_done": "#0D2920",
        "text_today_done": "#10B981",
        "border_today_done": "#10B981",
        "bg_coins": "#2B190E",
        "text_coins": "#F97316",
        "border_coins": "#F97316",
        "bg_time": "#10161F",
        "text_time": "#F3F4F6",
        "border_default": "#1E3A52",
        "border_width": 1,
        "text_primary": "#F3F4F6",
        "text_muted": "#94A3B8",
        "ok": "#10B981",
        "warn": "#F97316",
        "cyan": "#38BDF8",
        "stop": "#EF4444",
        "bg_ok_tint": "#0D2920",
        "bg_warn_tint": "#2B190E",
        "bg_cyan_tint": "#0E2536",
        "bg_stop_tint": "#331217",
        "text_on_ok_tint": "#34D399",
        "text_on_warn_tint": "#FB923C",
        "text_on_cyan_tint": "#38BDF8",
        "text_on_stop_tint": "#F87171",
    },
    "obsidian": {
        "bg_surface": "#141922",
        "bg_elevated": "#1C2330",
        "bg_home": "#1C2330",
        "text_home": "#F3F4F6",
        "border_home": "#3B475C",
        "bg_today": "#141922",
        "text_today": "#F3F4F6",
        "bg_today_done": "#0D2920",
        "text_today_done": "#10B981",
        "border_today_done": "#10B981",
        "bg_coins": "#141922",
        "text_coins": "#10B981",
        "border_coins": "#2A3342",
        "bg_time": "#141922",
        "text_time": "#F3F4F6",
        "border_default": "#2A3342",
        "border_width": 1,
        "text_primary": "#F3F4F6",
        "text_muted": "#9CA3AF",
        "ok": "#10B981",
        "warn": "#F59E0B",
        "cyan": "#38BDF8",
        "stop": "#EF4444",
        "bg_ok_tint": "#0D2920",
        "bg_warn_tint": "#2D210B",
        "bg_cyan_tint": "#0E2A38",
        "bg_stop_tint": "#331217",
        "text_on_ok_tint": "#10B981",
        "text_on_warn_tint": "#F59E0B",
        "text_on_cyan_tint": "#38BDF8",
        "text_on_stop_tint": "#EF4444",
    },
    "toybox": {
        "bg_surface": "#FFFFFF",
        "bg_elevated": "#FEF08A",
        "bg_home": "#FEF08A",
        "text_home": "#0F172A",
        "border_home": "#1E293B",
        "bg_today": "#86EFAC",
        "text_today": "#0F172A",
        "bg_today_done": "#4ADE80",
        "text_today_done": "#0F172A",
        "border_today_done": "#1E293B",
        "bg_coins": "#FDE047",
        "text_coins": "#0F172A",
        "border_coins": "#1E293B",
        "bg_time": "#7DD3FC",
        "text_time": "#0F172A",
        "border_default": "#1E293B",
        "border_width": 2,
        "text_primary": "#0F172A",
        "text_muted": "#475569",
        "ok": "#15803D",
        "warn": "#C2410C",
        "cyan": "#0369A1",
        "stop": "#BE123C",
        "bg_ok_tint": "#86EFAC",
        "bg_warn_tint": "#FED7AA",
        "bg_cyan_tint": "#7DD3FC",
        "bg_stop_tint": "#FECDD3",
        "text_on_ok_tint": "#0F172A",
        "text_on_warn_tint": "#0F172A",
        "text_on_cyan_tint": "#0F172A",
        "text_on_stop_tint": "#9F1239",
    },
    "fieldcraft": {
        "bg_surface": "#1C2A24",
        "bg_elevated": "#263830",
        "bg_home": "#263830",
        "text_home": "#F4F1EA",
        "border_home": "#3B5247",
        "bg_today": "#1C2A24",
        "text_today": "#F4F1EA",
        "bg_today_done": "#2D7A53",
        "text_today_done": "#F4F1EA",
        "border_today_done": "#86EFAC",
        "bg_coins": "#263830",
        "text_coins": "#E5A94C",
        "border_coins": "#3B5247",
        "bg_time": "#1C2A24",
        "text_time": "#F4F1EA",
        "border_default": "#32473D",
        "border_width": 1,
        "text_primary": "#F4F1EA",
        "text_muted": "#B7C2B9",
        "ok": "#86EFAC",
        "warn": "#E5A94C",
        "cyan": "#7DD3C0",
        "stop": "#F87171",
        "bg_ok_tint": "#2D7A53",
        "bg_warn_tint": "#3D2F16",
        "bg_cyan_tint": "#1E3D35",
        "bg_stop_tint": "#401C1B",
        "text_on_ok_tint": "#F4F1EA",
        "text_on_warn_tint": "#E5A94C",
        "text_on_cyan_tint": "#F4F1EA",
        "text_on_stop_tint": "#FCA5A5",
    },
    "maker": {
        "bg_surface": "#202328",
        "bg_elevated": "#2A2F37",
        "bg_home": "#2A2F37",
        "text_home": "#F3F4F6",
        "border_home": "#434A56",
        "bg_today": "#202328",
        "text_today": "#F3F4F6",
        "bg_today_done": "#112D24",
        "text_today_done": "#10B981",
        "border_today_done": "#10B981",
        "bg_coins": "#FF5A1F",
        "text_coins": "#FFFFFF",
        "border_coins": "#FF5A1F",
        "bg_time": "#202328",
        "text_time": "#F3F4F6",
        "border_default": "#373D47",
        "border_width": 1,
        "text_primary": "#F3F4F6",
        "text_muted": "#9CA3AF",
        "ok": "#10B981",
        "warn": "#FF5A1F",
        "cyan": "#38BDF8",
        "stop": "#EF4444",
        "bg_ok_tint": "#112D24",
        "bg_warn_tint": "#3B1F14",
        "bg_cyan_tint": "#112A3A",
        "bg_stop_tint": "#38161A",
        "text_on_ok_tint": "#10B981",
        "text_on_warn_tint": "#FF7A47",
        "text_on_cyan_tint": "#38BDF8",
        "text_on_stop_tint": "#F87171",
    },
}

WAKE_EVENT = threading.Event()
FORCE_REFRESH_EVENT = threading.Event()


class KeepAliveHttpClient:
    """Reusable persistent HTTP/1.1 keep-alive client with automatic reconnect."""

    def __init__(self, base_url: str, default_timeout: float = HTTP_TIMEOUT_SEC) -> None:
        parsed = urlparse(base_url)
        self.scheme = (parsed.scheme or "http").lower()
        self.host = parsed.hostname or "127.0.0.1"
        self.port = parsed.port or (443 if self.scheme == "https" else 80)
        self.base_path = parsed.path.rstrip("/")
        self.default_timeout = default_timeout
        self._lock = threading.Lock()
        self._conn: http.client.HTTPConnection | None = None

    def _close_locked(self) -> None:
        if self._conn is not None:
            try:
                self._conn.close()
            except Exception:
                pass
            self._conn = None

    def _ensure_conn_locked(self, timeout: float) -> http.client.HTTPConnection:
        if self._conn is None:
            if self.scheme == "https":
                self._conn = http.client.HTTPSConnection(self.host, self.port, timeout=timeout)
            else:
                self._conn = http.client.HTTPConnection(self.host, self.port, timeout=timeout)
        else:
            self._conn.timeout = timeout
            if self._conn.sock is not None:
                try:
                    self._conn.sock.settimeout(timeout)
                except Exception:
                    pass
        return self._conn

    def request(
        self,
        method: str,
        path: str,
        body: bytes | None = None,
        headers: dict[str, str] | None = None,
        timeout: float | None = None,
    ) -> tuple[int, bytes] | None:
        req_timeout = self.default_timeout if timeout is None else timeout
        full_path = f"{self.base_path}{path}" if path.startswith("/") else f"{self.base_path}/{path}"
        req_headers = {"Connection": "keep-alive"}
        if headers:
            req_headers.update(headers)

        with self._lock:
            for attempt in range(2):
                reused = self._conn is not None
                conn = self._ensure_conn_locked(req_timeout)
                try:
                    conn.request(method, full_path, body=body, headers=req_headers)
                    resp = conn.getresponse()
                    data = resp.read()
                    status = resp.status
                    if resp.will_close:
                        self._close_locked()
                    return status, data
                except (
                    http.client.RemoteDisconnected,
                    http.client.CannotSendRequest,
                    http.client.ResponseNotReady,
                    http.client.BadStatusLine,
                    BrokenPipeError,
                    ConnectionResetError,
                    OSError,
                ):
                    self._close_locked()
                    if reused and attempt == 0:
                        continue
                    return None
                except Exception:
                    self._close_locked()
                    return None
        return None


_HTTP_CLIENT = KeepAliveHttpClient(AGENT_BASE, default_timeout=HTTP_TIMEOUT_SEC)


def http_get_json(path: str, timeout: float = HTTP_TIMEOUT_SEC):
    res = _HTTP_CLIENT.request("GET", path, timeout=timeout)
    if res is None:
        return None
    status, data = res
    if status < 200 or status >= 300:
        return None
    try:
        return json.loads(data.decode("utf-8"))
    except Exception:
        return None


def http_post_json(path: str, payload: dict | None = None, timeout: float = HTTP_TIMEOUT_SEC) -> bool:
    body = json.dumps(payload or {}).encode("utf-8")
    res = _HTTP_CLIENT.request(
        "POST",
        path,
        body=body,
        headers={"Content-Type": "application/json"},
        timeout=timeout,
    )
    if res is None:
        return False
    status, _ = res
    return 200 <= status < 300


def trigger_return_home() -> None:
    """Return to Workspace 1 (XploreOS Shell) and hide the native workspace bar."""
    ok = http_post_json("/api/kid/windows/home", {}, timeout=HTTP_TIMEOUT_SEC)
    if not ok:
        try:
            subprocess.run(
                ["swaymsg", f"workspace number 1; bar {BAR_ID} mode hide"],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                timeout=1.5,
                check=False,
            )
        except Exception:
            pass
    FORCE_REFRESH_EVENT.set()
    WAKE_EVENT.set()


def trigger_dictation_toggle() -> None:
    http_post_json("/api/kid/dictation/toggle", {}, timeout=HTTP_TIMEOUT_SEC)
    FORCE_REFRESH_EVENT.set()
    WAKE_EVENT.set()


def click_event_loop() -> None:
    """Listen for Swaybar click events on stdin."""
    try:
        for raw_line in sys.stdin:
            line = raw_line.strip()
            if not line or line in ("[", "]"):
                continue
            if line.startswith(","):
                line = line[1:].strip()
            if not line:
                continue
            try:
                event = json.loads(line)
            except Exception:
                continue
            if not isinstance(event, dict):
                continue
            button = event.get("button", 1)
            name = event.get("name", "")
            if button != 1:
                continue
            if name == "home":
                threading.Thread(target=trigger_return_home, daemon=True).start()
            elif name == "dictation":
                threading.Thread(target=trigger_dictation_toggle, daemon=True).start()
            else:
                FORCE_REFRESH_EVENT.set()
                WAKE_EVENT.set()
    except Exception:
        pass


def read_sysfs_battery() -> tuple[int | None, bool]:
    """Fallback direct battery read when agent bootstrap is momentarily unreachable."""
    root = Path("/sys/class/power_supply")
    if not root.exists():
        return None, False
    pct = None
    charging = False
    try:
        for entry in root.iterdir():
            typ_path = entry / "type"
            if not typ_path.exists():
                continue
            typ = typ_path.read_text(encoding="utf-8", errors="ignore").strip().lower()
            if typ == "battery":
                cap = entry / "capacity"
                if cap.exists():
                    pct = int(cap.read_text(encoding="utf-8", errors="ignore").strip())
                st = entry / "status"
                if st.exists():
                    charging = st.read_text(encoding="utf-8", errors="ignore").strip().lower() in (
                        "charging",
                        "full",
                    )
                break
    except Exception:
        pass
    return pct, charging


def resolve_visual_theme(bootstrap: dict | None) -> str:
    if isinstance(bootstrap, dict):
        profile = bootstrap.get("profile")
        raw = profile.get("visualTheme") if isinstance(profile, dict) else None
        if not raw:
            raw = bootstrap.get("visualTheme")
        if isinstance(raw, str) and raw in THEME_PALETTES:
            return raw
    return "xplore"


def pill(
    name: str,
    text: str,
    color: str = TEXT_PRIMARY,
    background: str = BG_SURFACE,
    border: str = BORDER_HAIRLINE,
    min_width: int | None = None,
    border_width: int = 1,
) -> dict:
    block = {
        "name": name,
        "full_text": f"  {text}  ",
        "color": color,
        "background": background,
        "border": border,
        "border_top": border_width,
        "border_bottom": border_width,
        "border_left": border_width,
        "border_right": border_width,
        "separator": False,
        "separator_block_width": 8,
        "align": "center",
    }
    if min_width is not None:
        block["min_width"] = min_width
    return block


def build_blocks(bootstrap: dict | None, checklist: dict | None, dictation: dict | None) -> list[dict]:
    blocks: list[dict] = []
    visual_theme = resolve_visual_theme(bootstrap)
    p = THEME_PALETTES[visual_theme]
    bw = int(p["border_width"])
    is_toybox = visual_theme == "toybox"
    border_default = str(p["border_default"])

    def status_border(semantic_color: str) -> str:
        return border_default if is_toybox else semantic_color

    # 1. Clickable Home (F12) / Close Parent Login pill
    active_ws = bootstrap.get("activeWorkspace") if isinstance(bootstrap, dict) else 1
    if active_ws == 9:
        blocks.append(
            pill(
                "home",
                "\u25c0 Close Login & Return (F12)",
                color=str(p["text_on_ok_tint"]),
                background=str(p["bg_ok_tint"]),
                border=status_border(str(p["ok"])),
                border_width=bw,
            )
        )
    else:
        blocks.append(
            pill(
                "home",
                "\u25c0 Home (F12)",
                color=str(p["text_home"]),
                background=str(p["bg_home"]),
                border=str(p["border_home"]),
                border_width=bw,
            )
        )

    # 2. Active external Wayland app title
    active_app = "Explorer App"
    if isinstance(bootstrap, dict):
        ext_windows = bootstrap.get("externalWindows") or []
        if isinstance(ext_windows, list) and ext_windows:
            focused = next((w for w in ext_windows if isinstance(w, dict) and w.get("focused")), None)
            chosen = focused or next((w for w in ext_windows if isinstance(w, dict)), None)
            if chosen and chosen.get("title"):
                active_app = str(chosen["title"])[:32]
    blocks.append(
        pill(
            "active_app",
            active_app,
            color=str(p["text_primary"]),
            background=str(p["bg_surface"]),
            border=border_default,
            border_width=bw,
        )
    )

    # 3. Dictation HUD pill (highlighted in Cyan when Listening, Warn when Transcribing)
    dict_state = dictation if isinstance(dictation, dict) else (
        bootstrap.get("dictation") if isinstance(bootstrap, dict) else None
    )
    status = str((dict_state or {}).get("status") or "idle").lower()
    if status == "listening":
        blocks.append(
            pill(
                "dictation",
                "\u25cf Dictation: Listening...",
                color=str(p["text_on_cyan_tint"]),
                background=str(p["bg_cyan_tint"]),
                border=status_border(str(p["cyan"])),
                border_width=bw,
            )
        )
    elif status == "transcribing":
        blocks.append(
            pill(
                "dictation",
                "\u25cc Dictation: Transcribing...",
                color=str(p["text_on_warn_tint"]),
                background=str(p["bg_warn_tint"]),
                border=status_border(str(p["warn"])),
                border_width=bw,
            )
        )
    elif status == "injected":
        blocks.append(
            pill(
                "dictation",
                "\u2713 Dictation: Sent",
                color=str(p["text_on_ok_tint"]),
                background=str(p["bg_ok_tint"]),
                border=status_border(str(p["ok"])),
                border_width=bw,
            )
        )
    elif status == "error":
        blocks.append(
            pill(
                "dictation",
                "! Dictation Error",
                color=str(p["text_on_stop_tint"]),
                background=str(p["bg_stop_tint"]),
                border=status_border(str(p["stop"])),
                border_width=bw,
            )
        )

    # 4. Today X/Y progress pill
    done_count = 0
    total_count = 0
    if isinstance(checklist, dict):
        cl_obj = checklist.get("checklist") if isinstance(checklist.get("checklist"), dict) else checklist
        items = cl_obj.get("items") if isinstance(cl_obj, dict) else None
        if isinstance(items, list):
            total_count = len(items)
            done_count = sum(
                1 for item in items
                if isinstance(item, dict) and item.get("status") in ("done", "approved")
            )
        elif isinstance(cl_obj, dict) and cl_obj.get("total") is not None:
            total_count = int(cl_obj.get("total") or 0)
            done_count = int(cl_obj.get("done") or 0)
    if total_count == 0 and isinstance(bootstrap, dict) and bootstrap.get("todayTotal") is not None:
        total_count = int(bootstrap.get("todayTotal") or 0)
        done_count = int(bootstrap.get("todayDone") or 0)
    if total_count > 0:
        all_done = done_count >= total_count
        blocks.append(
            pill(
                "today",
                f"Today {done_count}/{total_count}",
                color=str(p["text_today_done"]) if all_done else str(p["text_today"]),
                background=str(p["bg_today_done"]) if all_done else str(p["bg_today"]),
                border=str(p["border_today_done"]) if all_done else border_default,
                border_width=bw,
            )
        )

    # 4b. Compass AI live pill (strictly ASCII escapes for Unicode glyphs)
    if isinstance(bootstrap, dict):
        ai_cfg = bootstrap.get("aiConfig") if isinstance(bootstrap.get("aiConfig"), dict) else {}
        gbot = bootstrap.get("grokbot") if isinstance(bootstrap.get("grokbot"), dict) else {}
        ai_enabled = bool(gbot.get("enabled"))
        ai_live = str(gbot.get("mode") or "").lower() == "live"
        if ai_enabled and ai_live:
            alias = str(ai_cfg.get("displayAlias") or gbot.get("displayName") or "Compass").strip() or "Compass"
            blocks.append(
                pill(
                    "compass",
                    f"\u2726 {alias} \u00b7 Live",
                    color=str(p["text_on_ok_tint"]),
                    background=str(p["bg_ok_tint"]),
                    border=status_border(str(p["ok"])),
                    border_width=bw,
                )
            )

    # 5. Coins balance pill
    if isinstance(bootstrap, dict) and bootstrap.get("balance") is not None:
        balance = int(bootstrap["balance"])
        blocks.append(
            pill(
                "coins",
                f"{balance} Coins",
                color=str(p["text_coins"]),
                background=str(p["bg_coins"]),
                border=str(p["border_coins"]),
                border_width=bw,
            )
        )

    # 6. Time Left / Free Explore Mode pill
    if isinstance(bootstrap, dict):
        policies = bootstrap.get("policies") if isinstance(bootstrap.get("policies"), dict) else {}
        free_explore = bool(bootstrap.get("freeExploreMode") or policies.get("freeExploreMode"))
        screen_time = bootstrap.get("screenTime") if isinstance(bootstrap.get("screenTime"), dict) else {}
        remaining = screen_time.get("remainingMinutes")
        if free_explore:
            blocks.append(
                pill(
                    "time_left",
                    "Free Explore",
                    color=str(p["text_on_ok_tint"]),
                    background=str(p["bg_ok_tint"]),
                    border=status_border(str(p["ok"])),
                    border_width=bw,
                )
            )
        elif remaining is not None:
            rem_int = max(0, int(remaining))
            if rem_int <= 5:
                t_color = str(p["text_on_stop_tint"])
                t_bg = str(p["bg_stop_tint"])
                t_border = status_border(str(p["stop"]))
            elif rem_int <= 15:
                t_color = str(p["text_on_warn_tint"])
                t_bg = str(p["bg_warn_tint"])
                t_border = status_border(str(p["warn"]))
            else:
                t_color = str(p["text_time"])
                t_bg = str(p["bg_time"])
                t_border = border_default
            blocks.append(
                pill(
                    "time_left",
                    f"{rem_int}m left",
                    color=t_color,
                    background=t_bg,
                    border=t_border,
                    border_width=bw,
                )
            )

    # 7. Battery pill
    bat_pct = None
    charging = False
    if isinstance(bootstrap, dict) and isinstance(bootstrap.get("deviceControls"), dict):
        dc = bootstrap["deviceControls"]
        if dc.get("batteryPercent") is not None:
            bat_pct = int(dc["batteryPercent"])
        charging = bool(dc.get("acConnected") or dc.get("batteryStatus") in ("charging", "full"))
    if bat_pct is None:
        bat_pct, charging = read_sysfs_battery()

    if bat_pct is not None:
        icon = "\u26a1" if charging else "\U0001f50b"
        if bat_pct <= 10 and not charging:
            b_color = str(p["text_on_stop_tint"])
            b_bg = str(p["bg_stop_tint"])
            b_border = status_border(str(p["stop"]))
        elif bat_pct <= 20 and not charging:
            b_color = str(p["text_on_warn_tint"])
            b_bg = str(p["bg_warn_tint"])
            b_border = status_border(str(p["warn"]))
        elif charging:
            b_color = str(p["ok"])
            b_bg = str(p["bg_surface"])
            b_border = border_default
        else:
            b_color = str(p["text_primary"])
            b_bg = str(p["bg_surface"])
            b_border = border_default
        blocks.append(
            pill(
                "battery",
                f"{icon} {bat_pct}%",
                color=b_color,
                background=b_bg,
                border=b_border,
                border_width=bw,
            )
        )

    # 8. Clock
    now_str = time.strftime("%I:%M %p").lstrip("0")
    blocks.append(
        pill(
            "clock",
            now_str,
            color=str(p["text_primary"]),
            background=str(p["bg_surface"]),
            border=border_default,
            border_width=bw,
        )
    )

    return blocks


def sway_ipc_encode(msg_type: int, payload: str = "") -> bytes:
    raw = payload.encode("utf-8")
    return struct.pack("<6sII", SWAY_IPC_MAGIC, len(raw), msg_type) + raw


def _recv_exact(sock: socket.socket, size: int) -> bytes | None:
    chunks: list[bytes] = []
    remaining = size
    while remaining > 0:
        chunk = sock.recv(remaining)
        if not chunk:
            return None
        chunks.append(chunk)
        remaining -= len(chunk)
    return b"".join(chunks)


def sway_ipc_read_frame(sock: socket.socket) -> tuple[int, str] | None:
    header = _recv_exact(sock, SWAY_IPC_HEADER_SIZE)
    if header is None or header[:6] != SWAY_IPC_MAGIC:
        return None
    payload_len, msg_type = struct.unpack("<II", header[6:14])
    if payload_len == 0:
        return msg_type, ""
    body = _recv_exact(sock, payload_len)
    if body is None:
        return None
    return msg_type, body.decode("utf-8", errors="replace")


def should_poll_bar(ipc_connected: bool, active_workspace: int) -> bool:
    """Return False on Workspace 1 when Sway IPC confirms the native bar is hidden."""
    return not (ipc_connected and active_workspace == 1)


def get_workspace_snapshot() -> tuple[bool, int]:
    with _WORKSPACE_LOCK:
        return bool(_WORKSPACE_STATE["ipc_connected"]), int(_WORKSPACE_STATE["num"])


def set_workspace_snapshot(ipc_connected: bool, active_workspace: int | None = None) -> bool:
    with _WORKSPACE_LOCK:
        prev_ipc = bool(_WORKSPACE_STATE["ipc_connected"])
        prev_ws = int(_WORKSPACE_STATE["num"])
        _WORKSPACE_STATE["ipc_connected"] = ipc_connected
        if active_workspace is not None:
            _WORKSPACE_STATE["num"] = active_workspace
        return (prev_ipc != bool(_WORKSPACE_STATE["ipc_connected"])) or (
            prev_ws != int(_WORKSPACE_STATE["num"])
        )


def workspace_event_loop() -> None:
    """Subscribe to Sway IPC workspace events so Workspace 1 uses 0% CPU and 0 HTTP polls."""
    sock_path = os.environ.get("SWAYSOCK", "").strip()
    if not sock_path:
        _IPC_READY_EVENT.set()
        return

    while True:
        if not os.path.exists(sock_path):
            set_workspace_snapshot(False)
            _IPC_READY_EVENT.set()
            return
        sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        try:
            sock.settimeout(2.0)
            sock.connect(sock_path)
            sock.sendall(sway_ipc_encode(SWAY_IPC_GET_WORKSPACES))
            frame = sway_ipc_read_frame(sock)
            initial_ws = 1
            if frame is not None and frame[0] == SWAY_IPC_GET_WORKSPACES:
                try:
                    workspaces = json.loads(frame[1])
                    if isinstance(workspaces, list):
                        for ws in workspaces:
                            if isinstance(ws, dict) and ws.get("focused") and isinstance(ws.get("num"), int):
                                initial_ws = int(ws["num"])
                                break
                except Exception:
                    pass

            sock.sendall(sway_ipc_encode(SWAY_IPC_SUBSCRIBE, '["workspace"]'))
            sub_reply = sway_ipc_read_frame(sock)
            if sub_reply is None:
                raise OSError("Sway IPC subscribe failed")

            sock.settimeout(None)
            set_workspace_snapshot(True, initial_ws)
            _IPC_READY_EVENT.set()
            if initial_ws != 1:
                FORCE_REFRESH_EVENT.set()
                WAKE_EVENT.set()

            while True:
                ev_frame = sway_ipc_read_frame(sock)
                if ev_frame is None:
                    break
                ev_type, ev_payload = ev_frame
                if ev_type != SWAY_IPC_EVENT_WORKSPACE:
                    continue
                try:
                    ev = json.loads(ev_payload)
                except Exception:
                    continue
                if not isinstance(ev, dict):
                    continue
                if ev.get("change") not in ("focus", "init", "move", "empty"):
                    continue
                cur = ev.get("current")
                if isinstance(cur, dict) and isinstance(cur.get("num"), int):
                    ws_num = int(cur["num"])
                    changed = set_workspace_snapshot(True, ws_num)
                    if changed or ws_num != 1:
                        FORCE_REFRESH_EVENT.set()
                        WAKE_EVENT.set()
        except Exception:
            pass
        finally:
            try:
                sock.close()
            except Exception:
                pass
            set_workspace_snapshot(False)
            _IPC_READY_EVENT.set()
        time.sleep(5.0)


def main() -> None:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")

    def _on_sigcont(_signum, _frame) -> None:
        FORCE_REFRESH_EVENT.set()
        WAKE_EVENT.set()

    if hasattr(signal, "SIGCONT"):
        try:
            signal.signal(signal.SIGCONT, _on_sigcont)
        except Exception:
            pass

    # Start stdin click-event handler thread and Sway IPC workspace watcher
    listener = threading.Thread(target=click_event_loop, daemon=True)
    listener.start()
    ws_watcher = threading.Thread(target=workspace_event_loop, daemon=True)
    ws_watcher.start()
    _IPC_READY_EVENT.wait(timeout=0.1)

    # Emit Swaybar JSON protocol v1 header with explicit SIGSTOP (19) / SIGCONT (18)
    # so Sway pauses this process completely (0% CPU, 0 HTTP) while hidden on Workspace 1.
    sys.stdout.write('{"version":1,"click_events":true,"stop_signal":19,"cont_signal":18}\n[\n')
    sys.stdout.flush()

    bootstrap_cache = None
    checklist_cache = None
    last_slow_poll = 0.0
    first_frame = True

    while True:
        ipc_connected, active_ws = get_workspace_snapshot()
        if not should_poll_bar(ipc_connected, active_ws):
            if first_frame:
                first_frame = False
                try:
                    sys.stdout.write("[]\n")
                    sys.stdout.flush()
                except BrokenPipeError:
                    break
            WAKE_EVENT.wait()
            WAKE_EVENT.clear()
            continue

        now = time.monotonic()
        force_refresh = FORCE_REFRESH_EVENT.is_set()
        if force_refresh:
            FORCE_REFRESH_EVENT.clear()

        if force_refresh or last_slow_poll == 0.0 or (now - last_slow_poll) >= SLOW_POLL_SEC:
            last_slow_poll = now
            fresh_boot = http_get_json("/api/kid/swaybar-state", timeout=HTTP_TIMEOUT_SEC)
            if fresh_boot is None:
                fresh_boot = http_get_json("/api/kid/bootstrap", timeout=HTTP_TIMEOUT_SEC)
            if fresh_boot is not None:
                bootstrap_cache = fresh_boot
            if isinstance(fresh_boot, dict) and isinstance(fresh_boot.get("checklist"), dict):
                checklist_cache = fresh_boot["checklist"]
            elif isinstance(fresh_boot, dict) and fresh_boot.get("todayTotal") is not None:
                checklist_cache = {
                    "done": int(fresh_boot.get("todayDone") or 0),
                    "total": int(fresh_boot.get("todayTotal") or 0),
                }
            else:
                fresh_cl = http_get_json("/api/kid/checklist", timeout=HTTP_TIMEOUT_SEC)
                if fresh_cl is not None:
                    checklist_cache = fresh_cl

        if not ipc_connected and isinstance(bootstrap_cache, dict) and bootstrap_cache.get("activeWorkspace") == 1:
            if first_frame:
                first_frame = False
                try:
                    sys.stdout.write("[]\n")
                    sys.stdout.flush()
                except BrokenPipeError:
                    break
            WAKE_EVENT.wait(timeout=IDLE_WS1_FALLBACK_POLL_SEC)
            WAKE_EVENT.clear()
            continue

        dictation = http_get_json("/api/kid/dictation/state", timeout=HTTP_TIMEOUT_SEC)
        blocks = build_blocks(bootstrap_cache, checklist_cache, dictation)

        prefix = "" if first_frame else ","
        first_frame = False
        try:
            sys.stdout.write(prefix + json.dumps(blocks, ensure_ascii=False, separators=(",", ":")) + "\n")
            sys.stdout.flush()
        except BrokenPipeError:
            break

        WAKE_EVENT.wait(timeout=FAST_POLL_SEC)
        WAKE_EVENT.clear()


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
