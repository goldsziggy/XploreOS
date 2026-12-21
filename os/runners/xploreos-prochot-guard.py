#!/usr/bin/env python3
"""
XploreOS 2015 MacBook Pro False BD PROCHOT Guard (v0.3.2)

Certain 2015 Retina MacBook Pros (e.g. MacBookPro12,1 / 11,4 / 11,5) develop
disconnected Apple SMC ambient/proximity thermistors (TA0P / TC0P reading -128 C)
or aged battery cells that cause the SMC to assert external BD PROCHOT#
continuously, hard-clamping the Intel CPU to 500 MHz even while the CPU die
(coretemp) is ~45 C.

This oneshot guard checks four strict thermal safety preconditions before
clearing bit 0 (Enable Bidirectional PROCHOT#) of MSR_POWER_CTL (0x1FC):
  1. Hardware is an Apple MacBook with Intel CPU.
  2. Intel on-die coretemp package temperature is readable and < 75.0 C.
  3. Battery temperature (if present) is < 55.0 C.
  4. IA32_THERM_STATUS (0x19C) bit 0 (on-die thermal throttle) == 0,
     bit 2 (external PROCHOT# active) == 1, and MSR 0x1FC bit 0 == 1.

Clearing MSR 0x1FC bit 0 ONLY ignores the external SMC BD PROCHOT# input pin.
Intel's silicon on-die thermal throttling (TM1/TM2/TCC 105 C), THERMTRIP#
hardware emergency shutoff, and thermald remain 100% enabled and untouched.
"""

from __future__ import annotations

import glob
import os
import struct
import subprocess
import sys

MSR_IA32_THERM_STATUS = 0x19C
MSR_POWER_CTL = 0x1FC

MAX_SAFE_CPU_TEMP_MC = 75000
MAX_SAFE_BAT_TEMP_MC = 55000


def should_clear_bd_prochot(
    pkg_temp_mc: int | None,
    bat_temp_mc: int | None,
    therm_status: int,
    power_ctl: int,
) -> tuple[bool, str]:
    """Pure decision gate for clearing false external BD PROCHOT#."""
    if pkg_temp_mc is None:
        return False, "coretemp unreadable"
    if pkg_temp_mc >= MAX_SAFE_CPU_TEMP_MC:
        return False, f"cpu package too warm ({pkg_temp_mc / 1000.0:.1f} C)"
    if bat_temp_mc is not None and bat_temp_mc >= MAX_SAFE_BAT_TEMP_MC:
        return False, f"battery too warm ({bat_temp_mc / 1000.0:.1f} C)"
    if (therm_status & 0x1) != 0:
        return False, "on-die thermal status bit 0 active"
    if (power_ctl & 0x1) == 0:
        return False, "BD PROCHOT already cleared"
    if (therm_status & 0x4) == 0:
        return False, "external PROCHOT not asserted"
    return True, "confirmed false external BD PROCHOT on cool CPU"


def read_text(path: str) -> str:
    try:
        with open(path, "r", encoding="ascii", errors="ignore") as f:
            return f.read().strip()
    except OSError:
        return ""


def is_apple_macbook() -> bool:
    vendor = read_text("/sys/class/dmi/id/sys_vendor")
    product = read_text("/sys/class/dmi/id/product_name")
    return "Apple" in vendor and ("MacBook" in product or "Mac" in product)


def read_coretemp_pkg_mc() -> int | None:
    for hwmon in sorted(glob.glob("/sys/class/hwmon/hwmon*")):
        if read_text(os.path.join(hwmon, "name")) == "coretemp":
            raw = read_text(os.path.join(hwmon, "temp1_input"))
            if raw:
                try:
                    return int(raw)
                except ValueError:
                    return None
    return None


def read_battery_temp_mc() -> int | None:
    for hwmon in sorted(glob.glob("/sys/class/hwmon/hwmon*")):
        name = read_text(os.path.join(hwmon, "name"))
        if name.startswith("BAT"):
            raw = read_text(os.path.join(hwmon, "temp1_input"))
            if raw:
                try:
                    return int(raw)
                except ValueError:
                    return None
    return None


def ensure_kernel_modules() -> None:
    if not os.path.exists("/dev/cpu/0/msr"):
        try:
            subprocess.run(
                ["modprobe", "msr"],
                check=False,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
        except OSError:
            pass
    if read_coretemp_pkg_mc() is None:
        try:
            subprocess.run(
                ["modprobe", "coretemp"],
                check=False,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
        except OSError:
            pass


def main() -> int:
    if not is_apple_macbook():
        print("[xploreos-prochot-guard] Non-Apple hardware; skipping.")
        return 0

    ensure_kernel_modules()
    msr_paths = sorted(glob.glob("/dev/cpu/[0-9]*/msr"))
    if not msr_paths:
        print("[xploreos-prochot-guard] /dev/cpu/*/msr unavailable; skipping.")
        return 0

    pkg_temp_mc = read_coretemp_pkg_mc()
    bat_temp_mc = read_battery_temp_mc()
    dry_run = "--check" in sys.argv[1:]

    cleared = 0
    for msr_path in msr_paths:
        flags = os.O_RDONLY if dry_run else os.O_RDWR
        try:
            fd = os.open(msr_path, flags)
        except OSError as exc:
            print(f"[xploreos-prochot-guard] Cannot open {msr_path}: {exc}")
            continue
        try:
            therm = struct.unpack("<Q", os.pread(fd, 8, MSR_IA32_THERM_STATUS))[0]
            pctl = struct.unpack("<Q", os.pread(fd, 8, MSR_POWER_CTL))[0]
            ok, reason = should_clear_bd_prochot(pkg_temp_mc, bat_temp_mc, therm, pctl)
            if ok:
                new_pctl = pctl & ~0x1
                if not dry_run:
                    os.pwrite(fd, struct.pack("<Q", new_pctl), MSR_POWER_CTL)
                cleared += 1
                print(
                    f"[xploreos-prochot-guard] {msr_path}: MSR 0x1FC 0x{pctl:x} -> 0x{new_pctl:x} "
                    f"(pkg={(pkg_temp_mc or 0)/1000.0:.1f}C, therm=0x{therm:x}, {reason})"
                )
            elif msr_path.endswith("/cpu/0/msr"):
                print(
                    f"[xploreos-prochot-guard] No change on {msr_path}: {reason} "
                    f"(pkg={(pkg_temp_mc or 0)/1000.0:.1f}C, therm=0x{therm:x}, pctl=0x{pctl:x})"
                )
        finally:
            os.close(fd)

    if cleared > 0:
        print(f"[xploreos-prochot-guard] Cleared false BD PROCHOT on {cleared} CPU(s).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
