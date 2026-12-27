#!/usr/bin/env python3
"""
XploreOS Silent Hardware Fan Controller (xploreos-fand)

Controls Apple SMC fans when applesmc sensors are present using ONLY Intel
on-die coretemp CPU temperatures.

Why this exists:
  Older Intel Apple laptops frequently develop failed SMC proximity thermistors
  (TA0P, TC0P, TM0P, etc. reading -128 C). When left in SMC automatic mode
  (pwm1_enable=2), the SMC pegs the fan at 6200 RPM even while the CPU die is
  43 C. xploreos-fand ignores broken applesmc thermistors completely, drives a
  quiet hysteresis-smoothed curve from coretemp, and strictly releases control
  back to hardware SMC auto mode on exit, error, unreadable coretemp, or high
  die temperature (>= 90 C).

Zero external dependencies: Python 3 standard library only, pure ASCII source.
"""

from __future__ import annotations

import argparse
import dataclasses
import glob
import json
import math
import os
import re
import signal
import sys
import threading
import time
from typing import Any

DEFAULT_CONFIG_PATH = "/etc/xploreos/thermal.json"
DEFAULT_HWMON_ROOT = "/sys/class/hwmon"
DEFAULT_PLATFORM_ROOT = "/sys/devices/platform/applesmc.768"

POLL_INTERVAL_S = 2.0
SMC_REFRESH_INTERVAL_S = 60.0
COOL_HYSTERESIS_C = 2.0
FAILSAFE_HIGH_TEMP_C = 90.0
FAILSAFE_RESUME_TEMP_C = 82.0

PROFILES: dict[str, dict[str, float]] = {
    "quiet": {"low_temp": 62.0, "high_temp": 78.0, "max_temp": 88.0},
    "balanced": {"low_temp": 60.0, "high_temp": 75.0, "max_temp": 88.0},
    "cool": {"low_temp": 52.0, "high_temp": 68.0, "max_temp": 84.0},
}

DEFAULT_PROFILE = "balanced"
GENTLE_RAMP_FRACTION = 0.35

_FAN_INDEX_RE = re.compile(r"^fan(\d+)_(?:input|target|output|min|max|manual)$")
_TEMP_INPUT_RE = re.compile(r"^temp(\d+)_input$")


@dataclasses.dataclass(frozen=True)
class FanChannel:
    """Represents a single controllable Apple SMC fan channel."""

    index: int
    interface: str  # "hwmon" or "platform"
    min_rpm: int
    max_rpm: int
    input_path: str
    target_path: str
    mode_path: str
    manual_value: str
    auto_value: str


def _log(message: str) -> None:
    print(f"[xploreos-fand] {message}", flush=True)


def _read_text(path: str) -> str:
    try:
        with open(path, "r", encoding="ascii", errors="ignore") as f:
            return f.read().strip()
    except OSError:
        return ""


def _read_int(path: str) -> int | None:
    raw = _read_text(path)
    if not raw:
        return None
    try:
        return int(raw)
    except ValueError:
        return None


def _write_sysfs(path: str, value: str, dry_run: bool = False) -> bool:
    if dry_run:
        return True
    for attempt in range(2):
        try:
            with open(path, "w", encoding="ascii") as f:
                f.write(f"{value}\n")
            return True
        except OSError as exc:
            if attempt == 0:
                time.sleep(0.05)
                continue
            _log(f"WARN: failed writing {value!r} to {path}: {exc}")
            return False
    return False


def load_profile(config_path: str = DEFAULT_CONFIG_PATH) -> str:
    """Read active thermal profile name from JSON config; default to 'balanced'."""
    try:
        with open(config_path, "r", encoding="utf-8") as f:
            data = json.load(f)
    except (OSError, ValueError):
        return DEFAULT_PROFILE

    if not isinstance(data, dict):
        return DEFAULT_PROFILE

    raw_profile = data.get("profile")
    if isinstance(raw_profile, str):
        candidate = raw_profile.strip().lower()
        if candidate in PROFILES:
            return candidate
    return DEFAULT_PROFILE


def is_failsafe_temp(temp_c: float | None, in_failsafe: bool = False) -> bool:
    """
    Return True when hardware SMC auto failsafe must be active.

    Triggers immediately if coretemp is unreadable (None), non-finite, invalid,
    or >= 90.0 C. Once engaged, remains active until temp_c drops below 82.0 C.
    """
    if temp_c is None:
        return True
    if not math.isfinite(temp_c) or temp_c <= 0.0:
        return True
    if in_failsafe:
        return temp_c >= FAILSAFE_RESUME_TEMP_C
    return temp_c >= FAILSAFE_HIGH_TEMP_C


def _raw_curve_rpm(temp_c: float, min_rpm: int, max_rpm: int, cfg: dict[str, float]) -> float:
    low_t = cfg["low_temp"]
    high_t = cfg["high_temp"]
    max_t = cfg["max_temp"]
    span = float(max_rpm - min_rpm)
    mid_rpm = float(min_rpm) + GENTLE_RAMP_FRACTION * span

    if temp_c <= low_t:
        return float(min_rpm)
    if temp_c <= high_t:
        frac = (temp_c - low_t) / max(0.1, high_t - low_t)
        return float(min_rpm) + frac * (GENTLE_RAMP_FRACTION * span)
    if temp_c < max_t:
        frac = (temp_c - high_t) / max(0.1, max_t - high_t)
        return mid_rpm + frac * ((1.0 - GENTLE_RAMP_FRACTION) * span)
    return float(max_rpm)


def compute_target_rpm(
    temp_c: float | None,
    min_rpm: int,
    max_rpm: int,
    profile: str = DEFAULT_PROFILE,
    prev_rpm: int | None = None,
) -> int:
    """
    Compute smooth target fan RPM for the given CPU die temperature and profile.

    Curve shape:
      - temp_c <= low_temp: hold quiet min_rpm
      - low_temp < temp_c <= high_temp: gentle linear ramp (min_rpm -> min + 35% span)
      - high_temp < temp_c < max_temp: steeper linear ramp (mid -> max_rpm)
      - temp_c >= max_temp or failsafe/None: immediate max_rpm

    When prev_rpm is supplied, applies 2.0 C cool-down hysteresis and asymmetric
    slew-rate limiting so fans never hunt or surge acoustically.
    """
    low_rpm = max(0, int(min_rpm))
    high_rpm = max(low_rpm, int(max_rpm))
    if high_rpm <= low_rpm:
        return high_rpm

    if temp_c is None or not math.isfinite(temp_c) or temp_c <= 0.0:
        return high_rpm

    cfg = PROFILES.get(profile, PROFILES[DEFAULT_PROFILE])
    if is_failsafe_temp(temp_c, in_failsafe=False) or temp_c >= cfg["max_temp"]:
        return high_rpm

    raw_target = _raw_curve_rpm(temp_c, low_rpm, high_rpm, cfg)
    desired = int(round(raw_target))

    if prev_rpm is None:
        return max(low_rpm, min(high_rpm, desired))

    prev_clamped = max(low_rpm, min(high_rpm, int(prev_rpm)))
    span = high_rpm - low_rpm

    if desired > prev_clamped:
        # Responsive but acoustically smooth ramp-up
        max_up = max(400, int(round(0.20 * span)))
        stepped = min(desired, prev_clamped + max_up)
        return max(low_rpm, min(high_rpm, stepped))

    if desired < prev_clamped:
        # 2.0 C cool-down hysteresis: do not step down until temp has dropped
        # meaningfully below the level corresponding to prev_clamped
        hyst_target = int(round(_raw_curve_rpm(temp_c + COOL_HYSTERESIS_C, low_rpm, high_rpm, cfg)))
        if hyst_target >= prev_clamped:
            return prev_clamped
        max_down = max(200, int(round(0.08 * span)))
        stepped = max(hyst_target, prev_clamped - max_down)
        return max(low_rpm, min(high_rpm, stepped))

    return prev_clamped


def discover_coretemp_inputs(hwmon_root: str = DEFAULT_HWMON_ROOT) -> list[str]:
    """
    Discover valid Intel on-die coretemp temp*_input sysfs paths once.

    Strictly discovers ONLY hwmon devices with name == "coretemp" (Package id /
    Core sensors). NEVER touches broken -128 C applesmc thermistors.
    """
    if not os.path.isdir(hwmon_root):
        return []

    paths: list[str] = []
    for hwmon_dir in sorted(glob.glob(os.path.join(hwmon_root, "hwmon*"))):
        if _read_text(os.path.join(hwmon_dir, "name")).lower() != "coretemp":
            continue
        try:
            entries = sorted(os.listdir(hwmon_dir))
        except OSError:
            continue
        for entry in entries:
            m = _TEMP_INPUT_RE.match(entry)
            if not m:
                continue
            idx = m.group(1)
            label = _read_text(os.path.join(hwmon_dir, f"temp{idx}_label")).lower()
            if label and not (
                label.startswith("package")
                or label.startswith("core")
                or label.startswith("physical")
            ):
                continue
            paths.append(os.path.join(hwmon_dir, entry))
    return paths


def read_coretemp_max_c(
    hwmon_root: str = DEFAULT_HWMON_ROOT,
    sensor_paths: list[str] | None = None,
) -> float | None:
    """
    Read the maximum valid Intel on-die coretemp sensor in degrees C.

    Strictly reads ONLY hwmon devices with name == "coretemp" (Package id /
    Core sensors). NEVER reads broken -128 C applesmc thermistors.
    """
    paths = sensor_paths if sensor_paths is not None else discover_coretemp_inputs(hwmon_root)
    if not paths:
        return None

    readings: list[float] = []
    for sensor_path in paths:
        raw = _read_int(sensor_path)
        if raw is None:
            continue
        temp_c = raw / 1000.0 if abs(raw) > 200 else float(raw)
        if 1.0 <= temp_c <= 130.0:
            readings.append(temp_c)

    if not readings:
        return None
    return round(max(readings), 1)


def _scan_fan_directory(directory: str, interface_hint: str) -> list[FanChannel]:
    if not os.path.isdir(directory):
        return []
    try:
        entries = os.listdir(directory)
    except OSError:
        return []

    indices: set[int] = set()
    for entry in entries:
        m = _FAN_INDEX_RE.match(entry)
        if m:
            indices.add(int(m.group(1)))

    channels: list[FanChannel] = []
    for idx in sorted(indices):
        input_path = os.path.join(directory, f"fan{idx}_input")
        min_path = os.path.join(directory, f"fan{idx}_min")
        max_path = os.path.join(directory, f"fan{idx}_max")

        target_hwmon = os.path.join(directory, f"fan{idx}_target")
        pwm_enable = os.path.join(directory, f"pwm{idx}_enable")
        output_legacy = os.path.join(directory, f"fan{idx}_output")
        manual_legacy = os.path.join(directory, f"fan{idx}_manual")

        target_path = ""
        mode_path = ""
        manual_value = "1"
        auto_value = "2"
        iface = interface_hint

        if os.path.exists(target_hwmon) and os.path.exists(pwm_enable):
            target_path = target_hwmon
            mode_path = pwm_enable
            manual_value = "1"
            auto_value = "2"
            iface = "hwmon"
        elif os.path.exists(output_legacy) and os.path.exists(manual_legacy):
            target_path = output_legacy
            mode_path = manual_legacy
            manual_value = "1"
            auto_value = "0"
            iface = "platform"
        elif os.path.exists(output_legacy) and os.path.exists(pwm_enable):
            target_path = output_legacy
            mode_path = pwm_enable
            manual_value = "1"
            auto_value = "2"
            iface = "hwmon"
        else:
            continue

        raw_min = _read_int(min_path)
        raw_max = _read_int(max_path)
        min_rpm = raw_min if (raw_min is not None and 500 <= raw_min <= 4500) else 1299
        max_rpm = raw_max if (raw_max is not None and 3000 <= raw_max <= 9000) else 6199
        if max_rpm <= min_rpm:
            max_rpm = max(min_rpm + 1000, 6199)

        channels.append(
            FanChannel(
                index=idx,
                interface=iface,
                min_rpm=min_rpm,
                max_rpm=max_rpm,
                input_path=input_path,
                target_path=target_path,
                mode_path=mode_path,
                manual_value=manual_value,
                auto_value=auto_value,
            )
        )
    return channels


def discover_applesmc_fans(
    hwmon_root: str = DEFAULT_HWMON_ROOT,
    platform_root: str = DEFAULT_PLATFORM_ROOT,
) -> list[FanChannel]:
    """
    Discover all controllable Apple SMC fans across kernel 7.3+ hwmon and
    legacy /sys/devices/platform/applesmc.768 interfaces without duplicating
    the same physical fan index.
    """
    if os.path.isdir(hwmon_root):
        for hwmon_dir in sorted(glob.glob(os.path.join(hwmon_root, "hwmon*"))):
            if _read_text(os.path.join(hwmon_dir, "name")).lower() != "applesmc":
                continue
            hwmon_fans = _scan_fan_directory(hwmon_dir, "hwmon")
            if hwmon_fans:
                return hwmon_fans

    return _scan_fan_directory(platform_root, "platform")


def apply_fan_target(fan: FanChannel, target_rpm: int, dry_run: bool = False) -> bool:
    """Put a fan channel in manual mode and set its target RPM."""
    clamped = max(fan.min_rpm, min(fan.max_rpm, int(target_rpm)))
    ok_mode = _write_sysfs(fan.mode_path, fan.manual_value, dry_run=dry_run)
    ok_target = _write_sysfs(fan.target_path, str(clamped), dry_run=dry_run)
    return ok_mode and ok_target


def release_to_hardware_auto(fans: list[FanChannel], dry_run: bool = False) -> bool:
    """
    Strict thermal fail-safe release.

    Immediately commands max_rpm on every fan AND restores Apple SMC hardware
    automatic control (pwmN_enable=2 or fanN_manual=0) so firmware/silicon
    thermal protection is always active.
    """
    all_ok = True
    for fan in fans:
        ok_max = _write_sysfs(fan.target_path, str(fan.max_rpm), dry_run=dry_run)
        ok_auto = _write_sysfs(fan.mode_path, fan.auto_value, dry_run=dry_run)
        all_ok = all_ok and ok_max and ok_auto
    return all_ok


def _get_mtime_ns(path: str) -> int | None:
    try:
        return os.stat(path).st_mtime_ns
    except OSError:
        return None


def _parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="XploreOS Silent Hardware Fan Controller"
    )
    parser.add_argument(
        "--once",
        action="store_true",
        help="Run a single sensor read and curve step, then exit.",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Evaluate fan curve without writing to sysfs.",
    )
    parser.add_argument(
        "--check",
        action="store_true",
        help="Inspect sensors and print JSON status without modifying hardware (implies --once --dry-run).",
    )
    parser.add_argument(
        "--config",
        default=os.environ.get("XPLOREOS_THERMAL_CONFIG_PATH", DEFAULT_CONFIG_PATH),
        help="Path to thermal profile JSON config.",
    )
    parser.add_argument(
        "--interval",
        type=float,
        default=POLL_INTERVAL_S,
        help="Polling interval in seconds (default: 2.0).",
    )
    parser.add_argument(
        "--hwmon-root",
        default=DEFAULT_HWMON_ROOT,
        help=argparse.SUPPRESS,
    )
    parser.add_argument(
        "--platform-root",
        default=DEFAULT_PLATFORM_ROOT,
        help=argparse.SUPPRESS,
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = _parse_args(sys.argv[1:] if argv is None else argv)
    dry_run = bool(args.dry_run or args.check)
    run_once = bool(args.once or args.check)
    interval_s = max(0.5, float(args.interval))

    stop_requested = False
    reload_requested = False
    wake_event = threading.Event()

    def _on_stop(signum: int, _frame: Any) -> None:
        nonlocal stop_requested
        stop_requested = True
        wake_event.set()

    def _on_reload(signum: int, _frame: Any) -> None:
        nonlocal reload_requested
        reload_requested = True
        wake_event.set()

    signal.signal(signal.SIGTERM, _on_stop)
    signal.signal(signal.SIGINT, _on_stop)
    if hasattr(signal, "SIGHUP"):
        signal.signal(signal.SIGHUP, _on_reload)

    fans = discover_applesmc_fans(args.hwmon_root, args.platform_root)
    profile = load_profile(args.config)
    last_mtime = _get_mtime_ns(args.config)

    if args.check:
        temp_c = read_coretemp_max_c(args.hwmon_root)
        failsafe = is_failsafe_temp(temp_c, in_failsafe=False)
        fan_summaries = []
        for fan in fans:
            current_rpm = _read_int(fan.input_path)
            target_rpm = (
                fan.max_rpm
                if failsafe
                else compute_target_rpm(temp_c, fan.min_rpm, fan.max_rpm, profile, prev_rpm=None)
            )
            fan_summaries.append(
                {
                    "index": fan.index,
                    "interface": fan.interface,
                    "currentRpm": current_rpm,
                    "minRpm": fan.min_rpm,
                    "maxRpm": fan.max_rpm,
                    "targetRpm": target_rpm,
                    "modePath": fan.mode_path,
                    "targetPath": fan.target_path,
                }
            )
        summary = {
            "profile": profile,
            "cpuTempC": temp_c,
            "failsafe": failsafe,
            "fans": fan_summaries,
        }
        print(json.dumps(summary, indent=2), flush=True)
        return 0

    if not fans:
        _log("No controllable applesmc fans discovered.")
        if run_once:
            return 0
        # Wait cleanly in case applesmc loads late; avoid tight restart loops
        while not stop_requested:
            wake_event.wait(timeout=10.0)
            wake_event.clear()
            if stop_requested:
                return 0
            fans = discover_applesmc_fans(args.hwmon_root, args.platform_root)
            if fans:
                break
        if not fans:
            return 0

    _log(
        f"Starting with profile={profile}, fans={len(fans)} "
        f"({', '.join(f'fan{f.index}:{f.min_rpm}-{f.max_rpm}rpm[{f.interface}]' for f in fans)}), "
        f"dry_run={dry_run}"
    )

    coretemp_paths = discover_coretemp_inputs(args.hwmon_root)
    prev_rpms: dict[int, int | None] = {fan.index: None for fan in fans}
    last_written_mono: dict[int, float] = {fan.index: 0.0 for fan in fans}
    last_written_wall: dict[int, float] = {fan.index: 0.0 for fan in fans}
    in_failsafe = False
    manual_control_engaged = False
    released = False

    try:
        while not stop_requested:
            current_mtime = _get_mtime_ns(args.config)
            if reload_requested or current_mtime != last_mtime:
                reload_requested = False
                last_mtime = current_mtime
                new_profile = load_profile(args.config)
                if new_profile != profile:
                    _log(f"Profile switched: {profile} -> {new_profile}")
                    profile = new_profile

            if not coretemp_paths:
                coretemp_paths = discover_coretemp_inputs(args.hwmon_root)
            temp_c = read_coretemp_max_c(args.hwmon_root, sensor_paths=coretemp_paths)
            if temp_c is None:
                # Re-discover once in case hwmon indices changed after suspend/reload
                coretemp_paths = discover_coretemp_inputs(args.hwmon_root)
                temp_c = read_coretemp_max_c(args.hwmon_root, sensor_paths=coretemp_paths)
            now_failsafe = is_failsafe_temp(temp_c, in_failsafe=in_failsafe)

            if now_failsafe:
                if not in_failsafe:
                    _log(
                        f"FAILSAFE ENGAGED (cpu_temp={temp_c} C): setting max RPM and "
                        f"releasing fans to hardware SMC automatic mode."
                    )
                in_failsafe = True
                release_to_hardware_auto(fans, dry_run=dry_run)
                manual_control_engaged = False
                for fan in fans:
                    prev_rpms[fan.index] = fan.max_rpm
                    last_written_mono[fan.index] = 0.0
                    last_written_wall[fan.index] = 0.0
            else:
                if in_failsafe:
                    _log(
                        f"Failsafe cleared (cpu_temp={temp_c} C < {FAILSAFE_RESUME_TEMP_C} C): "
                        f"resuming quiet fan curve (profile={profile})."
                    )
                    in_failsafe = False
                    for fan in fans:
                        cur = _read_int(fan.input_path)
                        prev_rpms[fan.index] = cur if cur is not None else fan.max_rpm

                now_mono = time.monotonic()
                now_wall = time.time()
                for fan in fans:
                    target = compute_target_rpm(
                        temp_c,
                        fan.min_rpm,
                        fan.max_rpm,
                        profile=profile,
                        prev_rpm=prev_rpms[fan.index],
                    )
                    needs_refresh = (
                        not manual_control_engaged
                        or prev_rpms[fan.index] != target
                        or (now_mono - last_written_mono[fan.index]) >= SMC_REFRESH_INTERVAL_S
                        or abs(now_wall - last_written_wall[fan.index]) >= SMC_REFRESH_INTERVAL_S
                    )
                    if needs_refresh:
                        if apply_fan_target(fan, target, dry_run=dry_run):
                            manual_control_engaged = True
                            prev_rpms[fan.index] = target
                            last_written_mono[fan.index] = now_mono
                            last_written_wall[fan.index] = now_wall

            if run_once:
                return 0

            # Event-based sleep: zero sub-second wakeups while still handling SIGTERM/SIGHUP immediately
            if not stop_requested and not reload_requested:
                wake_event.wait(timeout=interval_s)
                wake_event.clear()
    except Exception as exc:
        _log(f"FATAL error in control loop: {exc}; releasing fans to hardware SMC auto.")
        release_to_hardware_auto(fans, dry_run=dry_run)
        released = True
        raise
    finally:
        if not released and not run_once and (manual_control_engaged or not dry_run):
            _log("Shutdown requested: restoring max RPM and hardware SMC automatic mode.")
            release_to_hardware_auto(fans, dry_run=dry_run)

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
