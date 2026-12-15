"""Build the Chrome download with a fixed allowlist and verify the archive."""

import json
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
EXT = ROOT / "禁渔期"
ASSET = ROOT / "dist" / "jinyuqi-chrome.zip"
FILES = """
base.css engine.js fish.svg glyphs.js manifest.json mark.svg
moderator.js platform.js popup.css popup.html popup.js profile.js
review.css review.html review.js viewer.js worker.js 使用说明.md
icons/16.png icons/32.png icons/48.png icons/128.png
""".split()


def build():
    manifest = json.loads((EXT / "manifest.json").read_text("utf-8"))
    version = manifest["version"]
    guide = ROOT / "安装指南.html"
    if f"v{version}" not in guide.read_text("utf-8"):
        raise ValueError("请同步安装指南的版本号")
    if version not in (EXT / "使用说明.md").read_text("utf-8"):
        raise ValueError("请同步使用说明的版本号")
    if version != json.loads((ROOT / "package.json").read_text("utf-8"))["version"]:
        raise ValueError("请同步 package.json 的版本号")
    scripts = [s for block in manifest["content_scripts"] for s in block["js"]]
    required = [
        *scripts,
        *manifest["icons"].values(),
        manifest["action"]["default_popup"],
        manifest["background"]["service_worker"],
    ]
    if set(required) - set(FILES):
        raise ValueError("清单引用了未打包的文件")
    paths = [guide, ROOT / "LICENSE", *(EXT / f for f in FILES)]
    contents = {}
    for path in paths:
        if path.resolve() != path or not path.is_file():
            raise ValueError(f"缺少文件或包含链接 {path.name}")
        contents[path.relative_to(ROOT).as_posix()] = path.read_bytes()

    ASSET.parent.mkdir(exist_ok=True)
    with zipfile.ZipFile(ASSET, "w") as archive:
        for name, data in sorted(contents.items()):
            entry = zipfile.ZipInfo(name)
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            archive.writestr(entry, data, zipfile.ZIP_DEFLATED, compresslevel=9)

    with zipfile.ZipFile(ASSET) as archive:
        if {name: archive.read(name) for name in archive.namelist()} != contents:
            raise ValueError("打包校验失败")
    print(f"{ASSET.name} v{version} ({len(contents)} files)")


if __name__ == "__main__":
    build()
