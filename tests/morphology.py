"""Regression checks for local skeleton serialization and path boundaries."""

from __future__ import annotations

import importlib.util
import json
import tempfile
from pathlib import Path

import numpy as np
import pyarrow as pa
import pyarrow.parquet as parquet

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location(
    "morphology_preparation", ROOT / "FlyWire" / "tools" / "prepare-morphology.py"
)
if SPEC is None or SPEC.loader is None:
    raise RuntimeError("Cannot load morphology preparation")
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)


def main() -> None:
    """Test unsorted node identifiers, roots, invalid positions, and path escapes."""
    part = {
        "node_id": np.array([30, 10, 20]),
        "parent_id": np.array([20, -1, 10]),
        "x": np.array([3.0, 1.0, 2.0]),
        "y": np.zeros(3),
        "z": np.zeros(3),
    }
    offsets = np.zeros((1, 2), dtype="<u4")
    with tempfile.TemporaryFile(dir=ROOT / "tests") as detailed:
        count = MODULE.write_neuron(0, [part], detailed, offsets, 0)
        detailed.seek(0)
        records = np.fromfile(detailed, dtype=MODULE.RECORD)
    assert count == 3
    assert records["parent"].tolist() == [2, -1, 1]
    assert offsets.tolist() == [[0, 3]]
    assert records["x"].tolist() == [3.0, 1.0, 2.0]
    try:
        MODULE.safe_output("../../../DesktopFly/escape.bin")
    except ValueError:
        pass
    else:
        raise AssertionError("Escaping output path accepted")
    bad = {key: value.copy() for key, value in part.items()}
    bad["x"][0] = float("nan")
    with tempfile.TemporaryFile(dir=ROOT / "tests") as detailed:
        try:
            MODULE.write_neuron(0, [bad], detailed, offsets, 3)
        except ValueError:
            pass
        else:
            raise AssertionError("NaN geometry accepted")
    with tempfile.TemporaryDirectory(dir=ROOT / "tests") as directory:
        root = Path(directory)
        destination = root / "derived" / "brain"
        destination.mkdir(parents=True)
        source = root / "skeletons.parquet"
        (destination / "nodes.json").write_text(
            json.dumps([{"id": "100"}, {"id": "200"}]), encoding="utf-8"
        )
        parquet.write_table(
            pa.table(
                {
                    "node_id": [30, 10, 20, 1, 2, 7],
                    "parent_id": [20, -1, 10, -1, 1, -1],
                    "x": [3.0, 1.0, 2.0, 4.0, 5.0, 6.0],
                    "y": [0.0] * 6,
                    "z": [0.0] * 6,
                    "neuron": [100, 100, 100, 200, 200, 300],
                }
            ),
            source,
            row_group_size=2,
        )
        original = MODULE.ROOT, MODULE.DESTINATION, MODULE.SOURCE
        try:
            MODULE.ROOT, MODULE.DESTINATION, MODULE.SOURCE = root, destination, source
            MODULE.main()
            MODULE.SOURCE = ROOT / "README.md"
            try:
                MODULE.main()
            except ValueError as error:
                assert "outside data workspace" in str(error)
            else:
                raise AssertionError("External import source accepted")
        finally:
            MODULE.ROOT, MODULE.DESTINATION, MODULE.SOURCE = original
        assert np.fromfile(destination / "skeleton-records.bin", dtype=MODULE.RECORD)[
            "parent"
        ].tolist() == [2, -1, 1, -1, 0]
        assert np.fromfile(destination / "skeleton-offsets.bin", dtype="<u4").tolist() == [
            0,
            3,
            3,
            2,
        ]
        report = json.loads((destination / "morphology.json").read_text(encoding="utf-8"))
        assert report["skeletonNodes"] == 5 and report["unknownArchiveNeurons"] == 1
        assert not (destination / "morphology.bin").exists()
    print(
        "PASS: skeleton IDs, coordinates, parents, path boundaries and local Parquet import without separate metadata or obsolete overview."
    )


if __name__ == "__main__":
    main()
