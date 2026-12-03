"""
The provider's sharing limits (host_config.json): how much VRAM, CPU and RAM
renters may use. Chosen interactively on first run, or defaulted when headless,
and re-read on every heartbeat so edits from the desktop app apply live.
"""
import json
import os
import sys

from . import hardware, log, settings

logger = log.get("config")


def _console_input(prompt: str) -> str:
    """Read from the real console even when the script was piped (curl | bash)."""
    sys.stdout.write(prompt)
    sys.stdout.flush()
    try:
        if sys.stdin.isatty():
            return sys.stdin.readline().strip()
        with open("CONIN$" if os.name == "nt" else "/dev/tty", "r") as console:
            return console.readline().strip()
    except OSError:
        return ""


def _prompt_number(prompt, min_val, max_val, default, is_float=False):
    while True:
        raw = _console_input(f"{prompt} [Available: {max_val}, Default: {default}]: ")
        if not raw:
            return default
        try:
            value = float(raw) if is_float else int(raw)
        except ValueError:
            print(f"  Please enter a number between {min_val} and {max_val}.")
            continue
        if min_val <= value <= max_val:
            return value
        print(f"  Please enter a value between {min_val} and {max_val}.")


def _save(cfg: dict) -> dict:
    with open(settings.CONFIG_FILE, "w") as fh:
        json.dump(cfg, fh, indent=2)
    return cfg


def defaults(hw: dict) -> dict:
    return {
        "shared_vram_gb": hw["total_vram_gb"],
        "shared_cpus": max(1, hw["total_cpus"] - 1),
        "shared_ram_gb": max(2.0, round(hw["total_ram_gb"] * 0.75, 1)),
    }


def load_or_prompt(reconfigure: bool = False, non_interactive: bool = False) -> dict:
    hw = hardware.system_hardware()
    if os.path.exists(settings.CONFIG_FILE) and not reconfigure:
        cfg = current()
        if cfg:
            logger.info("Sharing limits: %s GB VRAM, %s CPUs, %s GB RAM (GPU: %s). "
                        "Run with --reconfigure to change.",
                        cfg.get("shared_vram_gb"), cfg.get("shared_cpus"), cfg.get("shared_ram_gb"), hw["gpu_name"])
            return cfg

    if non_interactive and not reconfigure:
        return _save(defaults(hw))

    print("\n" + "=" * 60)
    print("      Kinetic — Provider Resource Configuration")
    print("=" * 60)
    print(f"  GPU : {hw['gpu_name']} ({hw['total_vram_gb']} GB VRAM)")
    print(f"  CPU : {hw['total_cpus']} cores    RAM : {hw['total_ram_gb']} GB")
    print("-" * 60)
    print("How much do you want to share? (Enter accepts the default)\n")
    d = defaults(hw)
    cfg = {
        "shared_vram_gb": _prompt_number("→ Max VRAM to share (GB)", 0.5 if hw["total_vram_gb"] >= 1 else 0.1,
                                         hw["total_vram_gb"], d["shared_vram_gb"], is_float=True),
        "shared_cpus": _prompt_number("→ Max CPU cores to share", 1, hw["total_cpus"], d["shared_cpus"]),
        "shared_ram_gb": _prompt_number("→ Max system RAM to share (GB)", 1.0, hw["total_ram_gb"],
                                        d["shared_ram_gb"], is_float=True),
    }
    _save(cfg)
    print(f"\nSaved to {settings.CONFIG_FILE}\n")
    return cfg


_fallback: dict = {}


def current() -> dict:
    """Latest limits from host_config.json (falls back to the last good copy)."""
    global _fallback
    try:
        with open(settings.CONFIG_FILE) as fh:
            _fallback = json.load(fh)
    except (OSError, ValueError):
        pass
    return _fallback
