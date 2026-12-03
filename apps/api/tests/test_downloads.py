"""Public desktop-app downloads: listing, checksums, and nothing else reachable."""
import hashlib

import pytest

from kinetic_api.core import config


@pytest.fixture
def release_dir(tmp_path, monkeypatch):
    (tmp_path / "kinetic-provider-setup-0.2.0-x64.exe").write_bytes(b"windows installer")
    (tmp_path / "kinetic-provider-0.2.0-linux-x86_64.AppImage").write_bytes(b"appimage")
    (tmp_path / "kinetic-provider-0.2.0-linux-amd64.deb").write_bytes(b"deb")
    (tmp_path / "latest.yml").write_text("version: 0.2.0\n")
    (tmp_path / "builder-debug.yml").write_text("secret: no\n")   # served? only .yml updater files are
    (tmp_path / "notes.txt").write_text("not an installer")
    (tmp_path / "linux-unpacked").mkdir()
    (tmp_path.parent / "outside.exe").write_bytes(b"outside")
    monkeypatch.setattr(config, "DOWNLOADS_DIR", str(tmp_path))
    return tmp_path


def test_lists_installers_with_checksums_without_signing_in(client, release_dir):
    r = client.get("/downloads")
    assert r.status_code == 200
    items = r.json()["installers"]
    assert [i["platform"] for i in items] == ["windows", "linux", "linux"]
    exe = items[0]
    assert exe["version"] == "0.2.0" and exe["size_bytes"] == len(b"windows installer")
    assert exe["sha256"] == hashlib.sha256(b"windows installer").hexdigest()
    assert exe["url"].startswith(config.BACKEND_PUBLIC_URL + "/downloads/")


def test_downloads_a_file(client, release_dir):
    r = client.get("/downloads/kinetic-provider-0.2.0-linux-amd64.deb")
    assert r.status_code == 200 and r.content == b"deb"
    assert "attachment" in r.headers["content-disposition"]
    assert client.get("/downloads/latest.yml").status_code == 200    # electron-updater manifest


@pytest.mark.parametrize("name", [
    "notes.txt", "linux-unpacked", "..%2Foutside.exe", "%2E%2E%2Foutside.exe", "missing.exe", ".hidden.exe",
])
def test_nothing_else_is_reachable(client, release_dir, name):
    assert client.get(f"/downloads/{name}").status_code == 404


def test_empty_when_nothing_is_built(client, tmp_path, monkeypatch):
    monkeypatch.setattr(config, "DOWNLOADS_DIR", str(tmp_path / "nope"))
    assert client.get("/downloads").json() == {"installers": []}
