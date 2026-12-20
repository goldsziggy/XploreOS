#!/usr/bin/env python3
"""
XploreOS Native Swaybar Status Generator (SpaceX / xAI Obsidian Telemetry Bar)

Implements the Swaybar / i3bar JSON protocol v1 with click_events enabled.
Displayed on Workspace 2+ while native Wayland/Flatpak/retro apps run so
Home (F12), Today progress, Coins, Time Left, active Dictation HUD, Battery,
and Clock stay persistently visible and clickable.
"""

import json
import os
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path

AGENT_BASE = os.environ.get("XPLOREOS_AGENT_URL", "http://127.0.0.1:4000").rstrip("/")
BAR_ID = "xploreos-native-bar"

# SpaceX / xAI v0.3 Palette Tokens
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


def http_get_json(path: str, timeout: float = 0.8):
    req = urllib.request.Request(f"{AGENT_BASE}{path}", method="GET")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except Exception:
        return None


def http_post_json(path: str, payload: dict | None = None, timeout: float = 1.0) -> bool:
    body = json.dumps(payload or {}).encode("utf-8")
    req = urllib.request.Request(
        f"{AGENT_BASE}{path}",
        data=body,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout):
            return True
    except Exception:
        return False


def trigger_return_home() -> None:
    """Return to Workspace 1 (XploreOS Shell) and hide the native workspace bar."""
    http_post_json("/api/kid/windows/home", {}, timeout=1.0)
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


def trigger_dictation_toggle() -> None:
    http_post_json("/api/kid/dictation/toggle", {}, timeout=0.8)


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


def pill(
    name: str,
    text: str,
    color: str = TEXT_PRIMARY,
    background: str = BG_SURFACE,
    border: str = BORDER_HAIRLINE,
    min_width: int | None = None,
) -> dict:
    block = {
        "name": name,
        "full_text": f"  {text}  ",
        "color": color,
        "background": background,
        "border": border,
        "border_top": 1,
        "border_bottom": 1,
        "border_left": 1,
        "border_right": 1,
        "separator": False,
        "separator_block_width": 8,
        "align": "center",
    }
    if min_width is not None:
        block["min_width"] = min_width
    return block


def build_blocks(bootstrap: dict | None, checklist: dict | None, dictation: dict | None) -> list[dict]:
    blocks: list[dict] = []

    # 1. Clickable Home (F12) pill
    blocks.append(
        pill(
            "home",
            "\u25c0 Home (F12)",
            color=TEXT_PRIMARY,
            background=BG_ELEVATED,
            border="#3B475C",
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
            color=TEXT_PRIMARY,
            background=BG_SURFACE,
            border=BORDER_HAIRLINE,
        )
    )

    # 3. Dictation HUD pill (highlighted in Cyan when Listening, Amber when Transcribing)
    dict_state = dictation if isinstance(dictation, dict) else (
        bootstrap.get("dictation") if isinstance(bootstrap, dict) else None
    )
    status = str((dict_state or {}).get("status") or "idle").lower()
    if status == "listening":
        blocks.append(
            pill(
                "dictation",
                "\u25cf Dictation: Listening...",
                color=SEMANTIC_CYAN,
                background=BG_CYAN_TINT,
                border=SEMANTIC_CYAN,
            )
        )
    elif status == "transcribing":
        blocks.append(
            pill(
                "dictation",
                "\u25cc Dictation: Transcribing...",
                color=SEMANTIC_WARN,
                background=BG_AMBER_TINT,
                border=SEMANTIC_WARN,
            )
        )
    elif status == "injected":
        blocks.append(
            pill(
                "dictation",
                "\u2713 Dictation: Sent",
                color=SEMANTIC_OK,
                background=BG_EMERALD_TINT,
                border=SEMANTIC_OK,
            )
        )
    elif status == "error":
        blocks.append(
            pill(
                "dictation",
                "! Dictation Error",
                color=SEMANTIC_STOP,
                background=BG_CRIMSON_TINT,
                border=SEMANTIC_STOP,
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
    if total_count > 0:
        all_done = done_count >= total_count
        blocks.append(
            pill(
                "today",
                f"Today {done_count}/{total_count}",
                color=SEMANTIC_OK if all_done else TEXT_PRIMARY,
                background=BG_EMERALD_TINT if all_done else BG_SURFACE,
                border=SEMANTIC_OK if all_done else BORDER_HAIRLINE,
            )
        )

    # 5. Coins balance pill
    if isinstance(bootstrap, dict) and bootstrap.get("balance") is not None:
        balance = int(bootstrap["balance"])
        blocks.append(
            pill(
                "coins",
                f"{balance} Coins",
                color=SEMANTIC_OK,
                background=BG_SURFACE,
                border=BORDER_HAIRLINE,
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
                    color=SEMANTIC_OK,
                    background=BG_EMERALD_TINT,
                    border=SEMANTIC_OK,
                )
            )
        elif remaining is not None:
            rem_int = max(0, int(remaining))
            if rem_int <= 5:
                t_color, t_bg, t_border = SEMANTIC_STOP, BG_CRIMSON_TINT, SEMANTIC_STOP
            elif rem_int <= 15:
                t_color, t_bg, t_border = SEMANTIC_WARN, BG_AMBER_TINT, SEMANTIC_WARN
            else:
                t_color, t_bg, t_border = TEXT_PRIMARY, BG_SURFACE, BORDER_HAIRLINE
            blocks.append(
                pill("time_left", f"{rem_int}m left", color=t_color, background=t_bg, border=t_border)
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
            b_color, b_bg, b_border = SEMANTIC_STOP, BG_CRIMSON_TINT, SEMANTIC_STOP
        elif bat_pct <= 20 and not charging:
            b_color, b_bg, b_border = SEMANTIC_WARN, BG_AMBER_TINT, SEMANTIC_WARN
        elif charging:
            b_color, b_bg, b_border = SEMANTIC_OK, BG_SURFACE, BORDER_HAIRLINE
        else:
            b_color, b_bg, b_border = TEXT_PRIMARY, BG_SURFACE, BORDER_HAIRLINE
        blocks.append(
            pill("battery", f"{icon} {bat_pct}%", color=b_color, background=b_bg, border=b_border)
        )

    # 8. Clock
    now_str = time.strftime("%I:%M %p").lstrip("0")
    blocks.append(
        pill("clock", now_str, color=TEXT_PRIMARY, background=BG_SURFACE, border=BORDER_HAIRLINE)
    )

    return blocks


def main() -> None:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")

    # Start stdin click-event handler thread
    listener = threading.Thread(target=click_event_loop, daemon=True)
    listener.start()

    # Emit Swaybar JSON protocol v1 header
    sys.stdout.write('{"version":1,"click_events":true}\n[\n')
    sys.stdout.flush()

    bootstrap_cache = None
    checklist_cache = None
    last_slow_poll = 0.0
    first_frame = True

    while True:
        now = time.monotonic()
        if now - last_slow_poll >= 2.0:
            last_slow_poll = now
            fresh_boot = http_get_json("/api/kid/bootstrap", timeout=0.8)
            if fresh_boot is not None:
                bootstrap_cache = fresh_boot
            fresh_cl = http_get_json("/api/kid/checklist", timeout=0.8)
            if fresh_cl is not None:
                checklist_cache = fresh_cl

        dictation = http_get_json("/api/kid/dictation/state", timeout=0.5)
        blocks = build_blocks(bootstrap_cache, checklist_cache, dictation)

        prefix = "" if first_frame else ","
        first_frame = False
        try:
            sys.stdout.write(prefix + json.dumps(blocks, ensure_ascii=False, separators=(",", ":")) + "\n")
            sys.stdout.flush()
        except BrokenPipeError:
            break

        time.sleep(0.5)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
