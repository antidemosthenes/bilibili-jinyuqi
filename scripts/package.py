"""Modified by antidemosthenes to validate and package independent Aggro releases."""

import argparse
import hashlib
import json
import re
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
EXT = ROOT / "禁渔期"
ASSET = ROOT / "dist" / "jinyuqi-aggro.zip"
REPO = "https://github.com/antidemosthenes/bilibili-jinyuqi"
FILES = """
base.css engine.js fish.svg glyphs.js manifest.json mark.svg
moderator.js platform.js popup.css popup.html popup.js profile.js
review.css review.html review.js viewer.js worker.js 使用说明.md
icons/16.png icons/32.png icons/48.png icons/128.png
""".split()


def validate_release(tag):
    manifest = json.loads((EXT / "manifest.json").read_text("utf-8"))
    version = manifest["version"]
    parts = version.split(".")
    if (len(parts) != 3 or any(not re.fullmatch(r"0|[1-9][0-9]{0,4}", p) for p in parts)
            or not 0 < max(map(int, parts)) <= 65535):
        raise ValueError("扩展版本号必须为有效的 X.Y.Z")
    expected = f"aggro-v{version}"
    if tag is not None and tag != expected:
        raise ValueError(f"标签与扩展版本不符，预期 {expected}")
    package = json.loads((ROOT / "package.json").read_text("utf-8"))
    if manifest["homepage_url"] != REPO or package["repository"]["url"] != f"git+{REPO}.git":
        raise ValueError("发布地址与 Aggro 仓库不符")
    notes = (ROOT / "releases" / f"{expected}.md").read_text("utf-8")
    heading = f"# 禁渔期 Aggro v{version}\n"
    if ASSET.name not in notes or not notes.startswith(heading):
        raise ValueError("请同步发布说明中的版本和文件名")
    if f"(releases/{expected}.md)" not in (ROOT / "README.md").read_text("utf-8"):
        raise ValueError("请更新 README.md 中的发布说明链接")
    guide = ROOT / "安装指南.html"
    header = re.search(r"<header>.*?</header>", guide.read_text("utf-8"), re.S)
    if not header or not re.search(rf"\bv{re.escape(version)}(?=\s|<)", header[0]):
        raise ValueError("请同步安装指南的版本号")
    if not (EXT / "使用说明.md").read_text("utf-8").startswith(heading):
        raise ValueError("请同步使用说明的版本号")
    if version != package["version"]:
        raise ValueError("请同步 package.json 的版本号")
    return expected, manifest


def package_contents(manifest):
    required = {
        *manifest["icons"].values(),
        manifest["action"]["default_popup"],
        manifest["background"]["service_worker"],
    }
    for block in manifest["content_scripts"]:
        required.update(block.get("js", []))
        required.update(block.get("css", []))
    for name in ("popup.html", "review.html"):
        html = (EXT / name).read_text("utf-8")
        required.update(re.findall(r"""\b(?:src|href)=["']([^"']+)["']""", html))
    missing = required.difference(FILES)
    if missing:
        raise ValueError(f"扩展引用了未打包的文件 {sorted(missing)}")
    paths = [ROOT / "安装指南.html", ROOT / "LICENSE", ROOT / "NOTICE", *(EXT / f for f in FILES)]
    contents = {}
    for path in paths:
        if path.resolve() != path or not path.is_file():
            raise ValueError(f"缺少文件或包含链接 {path.name}")
        contents[path.relative_to(ROOT).as_posix()] = path.read_bytes()
    return contents


def build(tag=None):
    expected, manifest = validate_release(tag)
    contents = package_contents(manifest)
    ASSET.parent.mkdir(exist_ok=True)
    with zipfile.ZipFile(ASSET, "w") as archive:
        for name, data in sorted(contents.items()):
            entry = zipfile.ZipInfo(name)
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            archive.writestr(entry, data, zipfile.ZIP_DEFLATED, compresslevel=9)

    with zipfile.ZipFile(ASSET) as archive:
        if archive.namelist() != sorted(contents) or any(
            archive.read(name) != data for name, data in contents.items()
        ):
            raise ValueError("打包校验失败")
    digest = hashlib.sha256(ASSET.read_bytes()).hexdigest()
    ASSET.with_suffix(".zip.sha256").write_text(f"{digest}  {ASSET.name}\n", encoding="ascii", newline="\n")
    print(f"{ASSET.name} {expected} ({len(contents)} files) SHA-256 {digest}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--tag")
    build(parser.parse_args().tag)
