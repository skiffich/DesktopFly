"""Regression checks for exact root IDs and contact indexing."""

import importlib.util
import tempfile
import unittest
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location(
    "prepare_synapses", ROOT / "FlyWire/tools/prepare-synapses.py"
)
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)


class SynapseIndexTests(unittest.TestCase):
    def test_exact_18_digit_ids(self) -> None:
        roots = np.array(
            [720575940628857210, 720575940628857211, 720575940628857219], dtype=np.uint64
        )
        mapped, valid = MODULE.map_roots(
            roots.astype(np.int64), roots, np.array([2, 0, 1], dtype=np.uint32)
        )
        np.testing.assert_array_equal(mapped, [2, 0, 1])
        self.assertTrue(valid.all())
        _, valid = MODULE.map_roots(
            np.array([0, 720575940628857212], dtype=np.int64), roots, np.arange(3)
        )
        self.assertFalse(valid.any())
        with self.assertRaises(ValueError):
            MODULE.map_roots(roots.astype(float), roots, np.arange(3))

    def test_stable_chunk_index(self) -> None:
        records = np.zeros(5, dtype=MODULE.RECORD)
        records["pre"] = [2, 0, 2, 1, 0]
        records["post"] = [11, 12, 13, 14, 15]
        cursor = np.array([0, 2, 3], dtype=np.int64)
        with tempfile.TemporaryDirectory(dir=ROOT / "tests") as directory:
            output = np.memmap(
                Path(directory) / "contacts.bin", mode="w+", dtype=MODULE.RECORD, shape=(5,)
            )
            MODULE.index_chunk(records, "pre", cursor, output)
            np.testing.assert_array_equal(output["pre"], [0, 0, 1, 2, 2])
            np.testing.assert_array_equal(output["post"], [12, 15, 14, 11, 13])
            np.testing.assert_array_equal(cursor, [2, 3, 5])
            del output


if __name__ == "__main__":
    unittest.main()
