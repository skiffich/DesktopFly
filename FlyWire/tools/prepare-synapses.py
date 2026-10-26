"""Index proofread v783 synapse contacts for local, per-neuron inspection."""

from __future__ import annotations

import json
import logging
from pathlib import Path

import numpy as np
import pyarrow as pa

ROOT = Path(__file__).resolve().parents[1]
LOGGER = logging.getLogger(__name__)
RECORD = np.dtype([("pre", "<u4"), ("post", "<u4"), ("pre_xyz", "<f4", 3), ("post_xyz", "<f4", 3)])
CHUNK_ROWS = 1_000_000


def safe_path(relative: str) -> Path:
    path = ROOT / relative
    if path.is_symlink() or not path.resolve().is_relative_to(ROOT):
        raise ValueError("Path outside data workspace")
    return path


def map_roots(
    values: np.ndarray, roots: np.ndarray, indices: np.ndarray
) -> tuple[np.ndarray, np.ndarray]:
    if values.dtype.kind not in "iu":
        raise ValueError("Root IDs must be exact integers")
    # Mixed signed/unsigned search promotes 18-digit IDs to float64 and loses bits.
    values = values.astype(np.uint64, copy=False)
    positions = np.searchsorted(roots, values)
    clipped = np.minimum(positions, len(roots) - 1)
    return indices[clipped], (positions < len(roots)) & (roots[clipped] == values)


def index_chunk(records: np.ndarray, key: str, cursor: np.ndarray, output: np.memmap) -> None:
    order = np.argsort(records[key], kind="stable")
    ordered = records[order]
    unique, starts, counts = np.unique(ordered[key], return_index=True, return_counts=True)
    targets = np.repeat(cursor[unique] - starts, counts) + np.arange(len(ordered), dtype=np.int64)
    output[targets] = ordered
    cursor[unique] += counts


def main() -> None:
    nodes = json.loads(safe_path("derived/brain/nodes.json").read_text(encoding="utf-8"))
    ids = np.array([int(node["id"]) for node in nodes], dtype=np.uint64)
    ordering = np.argsort(ids)
    roots = ids[ordering]
    indices = ordering.astype(np.uint32)
    counts = {key: np.zeros(len(nodes), dtype=np.int64) for key in ("pre", "post")}
    temporary = safe_path("derived/brain/synapses-filtered.tmp")
    total = 0
    with (
        pa.memory_map(str(safe_path("raw/flywire_synapses_783.feather")), "r") as source,
        temporary.open("wb") as target,
    ):
        reader = pa.ipc.open_file(source)
        required = ["pre_pt_root_id", "post_pt_root_id"] + [
            f"{side}_pt_position_{axis}" for side in ("pre", "post") for axis in "xyz"
        ]
        missing = set(required) - set(reader.schema.names)
        if missing:
            raise ValueError(f"Missing synapse columns: {sorted(missing)}")
        for batch_index in range(reader.num_record_batches):
            batch = reader.get_batch(batch_index)
            pre, valid_pre = map_roots(
                batch.column("pre_pt_root_id").to_numpy(zero_copy_only=False), roots, indices
            )
            post, valid_post = map_roots(
                batch.column("post_pt_root_id").to_numpy(zero_copy_only=False), roots, indices
            )
            valid = valid_pre & valid_post
            records = np.empty(int(valid.sum()), dtype=RECORD)
            records["pre"] = pre[valid]
            records["post"] = post[valid]
            for side in ("pre", "post"):
                coordinates = np.column_stack(
                    [
                        batch.column(f"{side}_pt_position_{axis}").to_numpy(zero_copy_only=False)[
                            valid
                        ]
                        for axis in "xyz"
                    ]
                )
                if not np.isfinite(coordinates).all():
                    raise ValueError("Non-finite contact coordinates")
                records[f"{side}_xyz"] = coordinates
                counts[side] += np.bincount(records[side], minlength=len(nodes))
            records.tofile(target)
            total += len(records)
            if batch_index % 100 == 0:
                LOGGER.info(
                    "Filtered batch %s/%s: %s contacts",
                    batch_index,
                    reader.num_record_batches,
                    total,
                )
    if total == 0 or total >= 2**32:
        raise ValueError("Unsupported contact count")
    raw = np.memmap(temporary, mode="r", dtype=RECORD, shape=(total,))
    for key, label in (("pre", "out"), ("post", "in")):
        offsets = np.concatenate(([0], np.cumsum(counts[key], dtype=np.int64)))
        destination = safe_path(f"derived/brain/synapses-{label}.bin.tmp")
        output = np.memmap(destination, mode="w+", dtype=RECORD, shape=(total,))
        cursor = offsets[:-1].copy()
        for start in range(0, total, CHUNK_ROWS):
            index_chunk(raw[start : start + CHUNK_ROWS], key, cursor, output)
        if not np.array_equal(cursor, offsets[1:]):
            raise ValueError("Contact index count mismatch")
        output.flush()
        del output
        destination.replace(safe_path(f"derived/brain/synapses-{label}.bin"))
        offsets.astype("<u4").tofile(safe_path(f"derived/brain/synapse-{label}-offsets.bin"))
        LOGGER.info("Indexed %s contacts: %s", label, total)
    del raw
    temporary.unlink()
    metadata = {
        "contacts": total,
        "neurons": len(nodes),
        "recordBytes": RECORD.itemsize,
        "fields": "uint32 pre, uint32 post, float32 pre_xyz[3], float32 post_xyz[3]",
        "units": "nanometres",
        "filter": "both roots in the 139255 proofread neuron set; no extra score threshold",
        "source": "https://zenodo.org/records/10676866",
        "sourceMd5": "f8f1b97c9d4b0ea9b4c8b287f6b99091",
    }
    safe_path("derived/brain/synapses.json").write_text(
        json.dumps(metadata, indent=2), encoding="utf-8"
    )
    LOGGER.info("Saved %s real synapse contacts", total)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    main()
