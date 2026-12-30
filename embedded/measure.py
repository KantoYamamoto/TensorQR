#!/usr/bin/env python3
"""Measure a standalone Cortex-M4F tq_predict implementation. Run with a single C file."""

import argparse
import json
import os
from pathlib import Path
import re
import shutil
import struct
import subprocess
import tempfile


FLAGS = """--target=arm-none-eabi -mcpu=cortex-m4 -mthumb -mfpu=fpv4-sp-d16
-mfloat-abi=hard -Oz -ffreestanding -fno-builtin -fstack-usage -fno-unwind-tables
-fno-asynchronous-unwind-tables -fno-math-errno -ffunction-sections -fdata-sections""".split()
FLASH, RAM = 0x08000000, 0x20000000

# Only the inference component is linked. No vector table, CRT, runtime libraries
# or external buffers. A nonempty .data also occupies Flash for its initial bytes.
LAYOUT = """
ENTRY(tq_predict)
SECTIONS {
  . = 0x08000000;
  .text : { *(.text*) }
  .rodata : { *(.rodata*) }
  __flash_end = .;
  .data 0x20000000 : AT(ALIGN(__flash_end, 4)) { *(.data*) }
  .bss (NOLOAD) : { *(.bss*) *(COMMON) }
  /DISCARD/ : { *(.ARM.exidx*) *(.ARM.extab*) *(.eh_frame*) *(.note*) *(.comment*) *(.ARM.attributes*) }
}
"""


def output(*args):
    return subprocess.check_output(args, text=True).strip()


def llvm(name):
    path = shutil.which(name)
    if path:
        return path
    if shutil.which("xcrun"):
        return output("xcrun", "--find", name)
    raise SystemExit(f"Add {name} to PATH to inspect the compiled object.")


def find_linker(flavor="gnu"):
    candidates = ("wasm-ld", "lld") if flavor == "wasm" else ("ld.lld", "arm-none-eabi-ld", "lld")
    for tool in candidates:
        path = shutil.which(tool)
        if path:
            return [path, "-flavor", flavor] if tool == "lld" else [path]
    # Some Android SDK installations include LLD outside PATH.
    sdk = os.getenv("ANDROID_HOME") or os.getenv("ANDROID_SDK_ROOT") or Path.home() / "Library/Android/sdk"
    for path in sorted(Path(sdk).glob("build-tools/*/lld"), reverse=True):
        if os.access(path, os.X_OK):
            return [str(path), "-flavor", flavor]
    return []


def footprint(path, linked):
    """Read the ELF32 section sizes and the actual load image extents."""
    raw = path.read_bytes()
    if raw[:6] != b"\x7fELF\x01\x01":
        raise ValueError("Expected a little-endian ELF32 file")
    phoff, shoff, _, _, phsize, phnum, shsize, shnum, strings = struct.unpack_from("<III6H", raw, 28)
    sections = [struct.unpack_from("<10I", raw, shoff + i * shsize) for i in range(shnum)]
    base = sections[strings][4]
    groups = {key: [] for key in ("text", "rodata", "data", "bss")}
    flash, ram = 0, 0
    for name, kind, flags, addr, _, size, _, _, alignment, _ in sections:
        if not (flags & 2) or not size:  # SHF_ALLOC
            continue
        label = raw[base + name:raw.index(b"\0", base + name)].decode()
        if label.startswith((".ARM.exidx", ".ARM.extab", ".eh_frame", ".note")):
            continue
        key = "bss" if kind == 8 else "data" if flags & 1 else "text" if flags & 4 else "rodata"
        groups[key].append((size, max(1, alignment)))
        # NOLOAD .bss can lie outside all PT_LOAD segments on older LLD.
        if linked and addr >= RAM:
            ram = max(ram, addr + size - RAM)
    totals = {key: sum(n for n, _ in entries) for key, entries in groups.items()}
    if linked:
        for i in range(phnum):
            kind, _, _, lma, filesz, _, _, _ = struct.unpack_from("<8I", raw, phoff + i * phsize)
            if kind != 1:  # PT_LOAD only. File offsets may include large ELF page gaps.
                continue
            if filesz:
                if not FLASH <= lma < RAM:
                    raise ValueError("Unexpected Flash load address")
                flash = max(flash, lma + filesz - FLASH)
    else:
        # Project all allocatable object sections, respecting their alignments.
        def place(start, entries):
            for size, align in entries:
                start += (-start % align) + size
            return start

        flash = place(0, groups["text"] + groups["rodata"])
        data = place(0, groups["data"])
        if data:
            flash += (-flash % 4) + data
        ram = place(data, groups["bss"])
    return {
        "flash_bytes": flash, "static_ram_bytes": ram,
        "sections": {"." + key: value for key, value in totals.items()},
        "flash_gap_bytes": flash - totals["text"] - totals["rodata"] - totals["data"],
        "ram_gap_bytes": ram - totals["data"] - totals["bss"],
    }


def stack_usage(obj):
    """Sum Clang's frame sizes along the longest reachable direct call chain."""
    frames, dynamic, indirect = {}, set(), set()
    for line in obj.with_suffix(".su").read_text().splitlines():
        source, size, mode = line.split("\t")
        name = source.rsplit(":", 1)[-1]
        frames[name] = int(size)
        if mode != "static":
            dynamic.add(name)
    if "tq_predict" not in frames:
        raise ValueError("Expected an exported tq_predict function")

    # -ffunction-sections emits relocations for inter-function calls and tail
    # branches. Count a tail call as an ordinary call for a conservative bound.
    calls = {name: set() for name in frames}
    current = None
    for line in output(llvm("llvm-objdump"), "-dr", "--no-show-raw-insn", obj).splitlines():
        match = re.match(r"^[\da-f]+ <([^>]+)>:", line)
        if match:
            current = match[1]
        if current not in calls:
            continue
        branch = re.search(r"\bR_ARM_(?:THM_)?(?:CALL|JUMP\d+)\s+(\S+)", line)
        if branch:
            calls[current].add(branch[1])
        if re.search(r"\bb(?:l)?x\s+(?:r\d+|ip|fp)\b", line):
            indirect.add(current)

    warnings, used = set(), set()

    def visit(name, ancestors):
        if name in ancestors:
            warnings.add("Recursive call to " + name)
            return 0, []
        if name not in frames:
            warnings.add("Missing frame for " + name)
            return 0, []
        if name in dynamic:
            warnings.add("Dynamic frame in " + name)
        if name in indirect:
            warnings.add("Indirect branch in " + name)
        used.add(name)
        children = [visit(callee, ancestors | {name}) for callee in sorted(calls[name])]
        size, path = max(children, default=(0, []))
        return size + frames[name], [name] + path

    size, path = visit("tq_predict", set())
    return {
        "stack_bytes": None if warnings else size,
        "stack_path": path if not warnings else [],
        "stack_frames": {name: frames[name] for name in sorted(used)},
        "stack_warnings": sorted(warnings),
    }


def measure(source, folder):
    obj, elf, script = (folder / name for name in ("model.o", "model.elf", "layout.ld"))
    subprocess.run(["clang", *FLAGS, "-c", source, "-o", obj], check=True)
    script.write_text(LAYOUT)
    linker = find_linker()
    report = {
        "source": source.name, "compiler": output("clang", "--version").splitlines()[0],
        "flags": FLAGS, "linked": False, "linker": None,
        "scope": "tq_predict and helpers only. Excludes model, RGB buffer, caller, interrupts, startup and QR reader.",
    }
    if linker:
        try:
            report["linker"] = output(*linker, "--version").splitlines()[0]
            command = [*linker, "-m", "armelf", "--gc-sections", "-T", script, "-o", elf, obj]
            result = subprocess.run(command, capture_output=True, text=True)
            report["linked"] = result.returncode == 0
            if result.stderr:
                report["link_diagnostics"] = result.stderr.replace(str(folder) + "/", "").strip()
        except (OSError, subprocess.CalledProcessError) as exc:
            report["link_diagnostics"] = str(exc)
    if not report["linked"]:
        report["estimate"] = "Object sections before dead code removal. Excludes any missing symbols and linker-generated code."
    binary = elf if report["linked"] else obj
    report["unresolved"] = sorted(output(llvm("llvm-nm"), "-u", "-j", binary).splitlines())
    report.update(footprint(binary, report["linked"]))
    report.update(stack_usage(obj))
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as temp:
        print(json.dumps(measure(args.source.resolve(), Path(temp)), indent=2))
