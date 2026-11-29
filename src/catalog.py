"""Generate or verify the bundled catalog from the pinned OctoPy release."""

import argparse
import importlib
import inspect
import json
from pathlib import Path

PINNED_VERSION = "0.16.0"
SOURCE_COMMIT = "2ba1cdbfb4d37f6107db122e274fb97d5c5a7940"
CATALOG_PATH = Path(__file__).with_name("default-catalog.json")
API_MODULES = (
    ("plotting", "Plotting"),
    ("fitting", "Fitting"),
    ("measurement", "Measurements"),
    ("electronics", "Electronics"),
    ("dimensions", "Dimensions"),
    ("methods", "Methods"),
    ("styling", "Styling"),
)


def _parameters(signature):
    required = []
    optional = []
    for parameter in signature.parameters.values():
        if parameter.kind in (inspect.Parameter.VAR_POSITIONAL, inspect.Parameter.VAR_KEYWORD):
            continue
        item = {
            "name": parameter.name,
            "keywordOnly": parameter.kind == inspect.Parameter.KEYWORD_ONLY,
        }
        if parameter.default is inspect.Parameter.empty:
            required.append(item)
        elif parameter.kind != inspect.Parameter.POSITIONAL_ONLY:
            optional.append(item)
    return required, optional


def _callable_entry(name, value, module_name, package_exports):
    signature = inspect.signature(value)
    required, optional = _parameters(signature)
    doc = inspect.getdoc(value) or ""
    import_statement = (
        f"from octopy import {name}"
        if name in package_exports
        else f"from octopy.{module_name} import {name}"
    )
    return {
        "name": name,
        "kind": "callable",
        "signature": str(signature),
        "description": doc.splitlines()[0] if doc else "",
        "required": required,
        "optional": optional,
        "importStatement": import_statement,
    }


def build_catalog(*, require_pin=True):
    package = importlib.import_module("octopy")
    version = getattr(package, "__version__", "unknown")
    if require_pin and version != PINNED_VERSION:
        raise RuntimeError(
            f"Expected LabPlotLib {PINNED_VERSION}, found {version}; "
            "update the catalog pin before regenerating."
        )

    package_exports = set(getattr(package, "__all__", ()))
    categories = []
    for module_name, label in API_MODULES:
        module = importlib.import_module(f"octopy.{module_name}")
        entries = [
            _callable_entry(name, value, module_name, package_exports)
            for name, value in inspect.getmembers(module)
            if not name.startswith("_")
            and (inspect.isfunction(value) or inspect.isclass(value))
            and value.__module__ == module.__name__
        ]
        if entries:
            categories.append({"id": module_name, "label": label, "entries": entries})

    dimensions = importlib.import_module("octopy.dimensions")
    units = [
        {
            "name": name,
            "kind": "value",
            "expression": name,
            "description": str(value),
            "importStatement": f"from octopy.dimensions import {name}",
        }
        for name, value in inspect.getmembers(dimensions)
        if not name.startswith("_")
        and isinstance(value, dimensions.Unit)
        and value.__class__.__module__ == dimensions.__name__
    ]
    if units:
        categories.append({"id": "units", "label": "SI units", "entries": units})

    constants_module = importlib.import_module("octopy.consts")
    constants = [
        {
            "name": name,
            "kind": "value",
            "expression": f"consts.{name}",
            "description": f"{value.unit}; {value.ref}",
            "importStatement": "from octopy import consts",
        }
        for name in constants_module.__all__
        if (value := getattr(constants_module, name, None)) is not None
    ]
    if constants:
        categories.append({"id": "constants", "label": "Constants", "entries": constants})

    symbols_module = importlib.import_module("octopy.symbols")
    symbols = [
        {
            "name": name,
            "value": value,
            "importStatement": "from octopy import symbols",
        }
        for name, value in symbols_module.symbols.items()
    ]
    return {
        "version": version,
        "sourceCommit": SOURCE_COMMIT if require_pin else None,
        "symbols": symbols,
        "categories": categories,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, help="write the generated JSON to this path")
    parser.add_argument(
        "--check",
        action="store_true",
        help="fail if the generated catalog differs from src/default-catalog.json",
    )
    parser.add_argument(
        "--installed",
        action="store_true",
        help="inspect any installed OctoPy version instead of enforcing the bundled pin",
    )
    args = parser.parse_args()
    if args.check and args.output:
        parser.error("--check cannot be combined with --output")
    if args.check and args.installed:
        parser.error("--check cannot be combined with --installed")

    rendered = json.dumps(
        build_catalog(require_pin=not args.installed), ensure_ascii=True, indent=2
    ) + "\n"
    if args.check:
        if CATALOG_PATH.read_text(encoding="utf-8") != rendered:
            raise SystemExit("The bundled catalog is stale; regenerate it with src/catalog.py.")
        print("The bundled catalog matches the pinned OctoPy release.")
    elif args.output:
        args.output.write_text(rendered, encoding="utf-8")
        print(f"Wrote {args.output}")
    else:
        print(rendered, end="")


if __name__ == "__main__":
    main()
