"""Fetch pinned public datasets, resume partial downloads and verify checksums."""

from __future__ import annotations

import hashlib
import json
import logging
import re
import sys
import time
import urllib.request
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[2]
HOSTS = {"raw.githubusercontent.com", "storage.googleapis.com", "zenodo.org"}
LOGGER = logging.getLogger(__name__)


def target_path(name: str) -> Path:
    if not re.fullmatch(r"[A-Za-z0-9_.-]+", name) or name in {".", ".."}:
        raise ValueError("Invalid dataset filename")
    path = ROOT / "FlyWire" / "raw" / name
    if path.is_symlink() or not path.resolve().is_relative_to(ROOT):
        raise ValueError("Dataset path outside workspace")
    return path


def check_url(url: str) -> None:
    parsed = urlparse(url)
    if (
        parsed.scheme != "https"
        or parsed.hostname not in HOSTS
        or parsed.username
        or parsed.password
        or parsed.port not in (None, 443)
    ):
        raise ValueError("Unapproved dataset URL")


class DatasetRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, request, response, code, message, headers, url):
        check_url(url)
        return super().redirect_request(request, response, code, message, headers, url)


def verify(path: Path, entry: dict) -> bool:
    if not path.exists() or path.stat().st_size != entry["bytes"]:
        return False
    algorithm = "sha256" if "sha256" in entry else "md5"
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, algorithm).hexdigest() == entry[algorithm]


def download(entry: dict) -> None:
    check_url(entry["url"])
    size = entry["bytes"]
    algorithm = "sha256" if "sha256" in entry else "md5"
    if (
        not isinstance(size, int)
        or size <= 0
        or not re.fullmatch(
            r"[0-9a-f]{64}" if algorithm == "sha256" else r"[0-9a-f]{32}", entry.get(algorithm, "")
        )
    ):
        raise ValueError("Invalid dataset size or checksum")
    destination = target_path(entry["name"])
    partial = target_path(entry["name"] + ".download")
    destination.parent.mkdir(parents=True, exist_ok=True)
    if destination.exists():
        if not verify(destination, entry):
            raise ValueError(f"Existing dataset is corrupt: {destination}; move it aside and retry")
        LOGGER.info("Verified %s", entry["name"])
        return
    if partial.exists() and partial.stat().st_size >= size:
        if verify(partial, entry):
            partial.replace(destination)
            return
        raise ValueError(f"Invalid partial archive: {partial}; move it aside and retry")
    start = partial.stat().st_size if partial.exists() else 0
    request = urllib.request.Request(
        entry["url"], headers={"Range": f"bytes={start}-", "User-Agent": "FlyWire-local-setup/1"}
    )
    opener = urllib.request.build_opener(DatasetRedirect())
    with opener.open(request, timeout=90) as response:
        if response.status == 206:
            if response.headers.get("Content-Range") != f"bytes {start}-{size - 1}/{size}":
                raise ValueError("Unexpected download range")
        elif response.status == 200:
            start = 0  # Some source hosts do not support range requests.
        else:
            raise ValueError("Unexpected download response")
        LOGGER.info(
            "Downloading %s (%.2f GB; resume %.1f%%)", entry["name"], size / 1e9, start / size * 100
        )
        reported = time.monotonic()
        with partial.open("ab" if start else "wb") as output:
            while chunk := response.read(1024 * 1024):
                if start + len(chunk) > size:
                    raise ValueError("Download exceeds pinned size")
                output.write(chunk)
                start += len(chunk)
                if time.monotonic() - reported >= 5:
                    LOGGER.info("%s: %.1f%%", entry["name"], start / size * 100)
                    reported = time.monotonic()
    if not verify(partial, entry):
        raise ValueError(
            f"Incomplete or corrupt download: {partial}; rerun to resume an incomplete file"
        )
    partial.replace(destination)
    LOGGER.info("Verified %s", entry["name"])


def main(names: list[str] | None = None) -> None:
    manifest = json.loads((ROOT / "setup" / "sources.json").read_text(encoding="utf-8"))
    known = {entry["name"] for entry in manifest["datasets"]}
    if names and set(names) - known:
        raise ValueError(f"Unknown datasets: {sorted(set(names) - known)}")
    for entry in manifest["datasets"]:
        if not names or entry["name"] in names:
            download(entry)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    try:
        main(sys.argv[1:])
    except (ValueError, OSError) as error:
        LOGGER.error("Download failed: %s", error)
        raise SystemExit(1) from error
