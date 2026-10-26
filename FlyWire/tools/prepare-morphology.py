"""Serialize published skeleton topology; prepare-curved-overview.mjs builds the GPU overview."""

from __future__ import annotations

import json
import logging
from pathlib import Path
from typing import BinaryIO

import numpy as np
import pyarrow.parquet as parquet

ROOT = Path(__file__).resolve().parents[1]
DESTINATION = ROOT / "derived" / "brain"
SOURCE = ROOT / "raw" / "sk_lod1_783_healed_ds2.parquet"
LOGGER = logging.getLogger(__name__)
RECORD = np.dtype([("x", "<f4"), ("y", "<f4"), ("z", "<f4"), ("parent", "<i4")])


def safe_output(name: str) -> Path:
    """Resolve outputs inside this project's data root, refusing symlinks."""
    path = DESTINATION / name
    if path.is_symlink() or not path.parent.resolve().is_relative_to(ROOT):
        raise ValueError("Unsafe output path")
    return path


def write_neuron(
    node_index: int,
    batches: list[dict[str, np.ndarray]],
    detailed: BinaryIO,
    offsets: np.ndarray,
    record_count: int,
) -> int:
    """Preserve coordinates and remap parent IDs to local record indices."""
    columns = {name: np.concatenate([part[name] for part in batches]) for name in batches[0]}
    ids, parent_ids = columns["node_id"], columns["parent_id"]
    if len(np.unique(ids)) != len(ids):
        raise ValueError("Duplicate skeleton node ID")
    order = np.argsort(ids)
    sorted_ids = ids[order]
    lookup = np.searchsorted(sorted_ids, parent_ids)
    valid = (parent_ids >= 0) & (lookup < len(ids))
    valid[valid] &= sorted_ids[lookup[valid]] == parent_ids[valid]
    parents = np.full(len(ids), -1, dtype="<i4")
    parents[valid] = order[lookup[valid]]
    records = np.empty(len(ids), dtype=RECORD)
    for axis in ("x", "y", "z"):
        records[axis] = columns[axis]
        if not np.isfinite(records[axis]).all():
            raise ValueError("Nonfinite skeleton coordinate")
    records["parent"] = parents
    records.tofile(detailed)
    offsets[node_index] = [record_count, len(ids)]
    return record_count + len(ids)


def main() -> None:
    """Read a complete local archive and write the detailed store and neuron offsets."""
    source = SOURCE.resolve(strict=True)
    nodes_path = (DESTINATION / "nodes.json").resolve(strict=True)
    if any(not path.is_relative_to(ROOT) for path in (source, nodes_path)):
        raise ValueError("Input outside data workspace")
    nodes = json.loads(nodes_path.read_text(encoding="utf-8"))
    index = {int(node["id"]): i for i, node in enumerate(nodes)}
    offsets = np.zeros((len(nodes), 2), dtype="<u4")
    outputs = ["skeleton-records.bin", "skeleton-offsets.bin"]
    for name in outputs:
        safe_output(name)
    paths = [safe_output(name + ".partial") for name in outputs]
    current_id: int | None = None
    pieces: list[dict[str, np.ndarray]] = []
    record_count = processed = unknown = 0
    seen: set[int] = set()

    with parquet.ParquetFile(source) as archive, paths[0].open("wb") as detailed:

        def flush() -> None:
            nonlocal record_count, processed, unknown
            if current_id is None or not pieces:
                return
            if current_id in seen:
                raise ValueError("Skeleton rows are not grouped by neuron")
            seen.add(current_id)
            if current_id not in index:
                unknown += 1
                return
            record_count = write_neuron(index[current_id], pieces, detailed, offsets, record_count)
            processed += 1
            if processed % 10000 == 0:
                LOGGER.info("Prepared %s neurons / %s skeleton nodes", processed, record_count)

        for batch in archive.iter_batches(
            batch_size=200_000, columns=["node_id", "parent_id", "x", "y", "z", "neuron"]
        ):
            arrays = {
                name: batch.column(name).to_numpy(zero_copy_only=False)
                for name in batch.schema.names
            }
            neuron_ids = arrays["neuron"]
            boundaries = np.concatenate(
                ([0], np.flatnonzero(neuron_ids[1:] != neuron_ids[:-1]) + 1, [len(neuron_ids)])
            )
            for start, stop in zip(boundaries[:-1], boundaries[1:]):
                neuron_id = int(neuron_ids[start])
                if current_id != neuron_id:
                    flush()
                    pieces = []
                    current_id = neuron_id
                pieces.append(
                    {
                        name: values[start:stop].copy()
                        for name, values in arrays.items()
                        if name != "neuron"
                    }
                )
        flush()
    offsets.tofile(paths[1])
    for name, temporary in zip(outputs, paths):
        temporary.replace(safe_output(name))
    report = {
        "neuronsWithSkeleton": processed,
        "neuronsWithoutSkeleton": len(nodes) - processed,
        "unknownArchiveNeurons": unknown,
        "skeletonNodes": record_count,
        "overviewSegments": 0,
        "overview": "not prepared; run prepare-curved-overview.mjs",
        "detail": "all nodes and parents from published LOD1 healed ds2 skeletons",
        "units": "nanometres",
        "source": "https://doi.org/10.5281/zenodo.10877326",
        "recordBytes": RECORD.itemsize,
    }
    safe_output("morphology.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    LOGGER.info("Complete: %s", json.dumps(report))


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    main()
