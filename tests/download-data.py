"""Offline checks for pinned downloads, resuming and path/host boundaries."""

import hashlib
import importlib.util
import io
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

SPEC = importlib.util.spec_from_file_location(
    "download_data", Path(__file__).resolve().parents[1] / "FlyWire/tools/download-data.py"
)
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)


class DownloadTests(unittest.TestCase):
    def setUp(self) -> None:
        self.directory = tempfile.TemporaryDirectory(dir=Path(__file__).parent)
        self.previous_root = MODULE.ROOT
        MODULE.ROOT = Path(self.directory.name)
        self.payload = b"neural download fixture"
        self.entry = {
            "name": "neurons.bin",
            "url": "https://zenodo.org/test",
            "bytes": len(self.payload),
            "sha256": hashlib.sha256(self.payload).hexdigest(),
        }
        self.target = MODULE.target_path(self.entry["name"])
        self.partial = MODULE.target_path(self.entry["name"] + ".download")
        self.target.parent.mkdir(parents=True)

    def tearDown(self) -> None:
        MODULE.ROOT = self.previous_root
        self.directory.cleanup()

    def response(self, content: bytes, status: int = 206, content_range: str | None = None):
        response = io.BytesIO(content)
        response.status = status
        response.headers = {"Content-Range": content_range}
        return patch.object(
            MODULE.urllib.request,
            "build_opener",
            return_value=Mock(open=Mock(return_value=response)),
        )

    def test_paths_and_hosts(self) -> None:
        for name in ("../outside", "..", "/outside", "C:\\outside", "nested/file"):
            with self.assertRaises(ValueError):
                MODULE.target_path(name)
        for url in (
            "http://zenodo.org/test",
            "https://localhost/test",
            "https://zenodo.org:444/test",
            "https://user@zenodo.org/test",
        ):
            with self.assertRaises(ValueError):
                MODULE.check_url(url)
        with patch.object(Path, "is_symlink", return_value=True), self.assertRaises(ValueError):
            MODULE.target_path("neurons.bin")

    def test_resume(self) -> None:
        self.partial.write_bytes(self.payload[:5])
        with self.response(
            self.payload[5:], content_range=f"bytes 5-{len(self.payload)-1}/{len(self.payload)}"
        ) as opener:
            MODULE.download(self.entry)
            self.assertEqual(
                opener.return_value.open.call_args.args[0].get_header("Range"), "bytes=5-"
            )
        self.assertEqual(self.target.read_bytes(), self.payload)
        self.assertFalse(self.partial.exists())

    def test_host_without_ranges(self) -> None:
        self.partial.write_bytes(self.payload[:5])
        with self.response(self.payload, status=200):
            MODULE.download(self.entry)
        self.assertEqual(self.target.read_bytes(), self.payload)

    def test_bad_range_and_overflow(self) -> None:
        self.partial.write_bytes(self.payload[:5])
        with (
            self.response(self.payload, content_range="bytes 0-100/101"),
            self.assertRaises(ValueError),
        ):
            MODULE.download(self.entry)
        self.assertEqual(self.partial.read_bytes(), self.payload[:5])
        with self.response(self.payload + b"overflow", status=200), self.assertRaises(ValueError):
            MODULE.download(self.entry)
        self.assertFalse(self.target.exists())

    def test_existing_and_completed_partial(self) -> None:
        self.partial.write_bytes(self.payload)
        with patch.object(MODULE.urllib.request, "build_opener") as opener:
            MODULE.download(self.entry)
            MODULE.download(self.entry)
            opener.assert_not_called()
        self.target.write_bytes(b"broken")
        with self.assertRaises(ValueError):
            MODULE.download(self.entry)
        self.assertEqual(self.target.read_bytes(), b"broken")

    def test_checksum_and_manifest_validation(self) -> None:
        with self.response(b"x" * len(self.payload), status=200), self.assertRaises(ValueError):
            MODULE.download(self.entry)
        self.assertFalse(self.target.exists())
        for change in ({"bytes": -1}, {"sha256": "invalid"}, {"url": "file:///secret"}):
            with self.assertRaises(ValueError):
                MODULE.download({**self.entry, **change})

    def test_selected_inputs(self) -> None:
        setup = MODULE.ROOT / "setup"
        setup.mkdir()
        (setup / "sources.json").write_text(
            '{"datasets": [{"name": "core.gz"}, {"name": "contacts.gz"}]}', encoding="utf-8"
        )
        with patch.object(MODULE, "download") as download:
            MODULE.main(["contacts.gz"])
            download.assert_called_once_with({"name": "contacts.gz"})
            with self.assertRaises(ValueError):
                MODULE.main(["unknown.gz"])


if __name__ == "__main__":
    unittest.main()
