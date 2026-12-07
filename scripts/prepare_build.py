import json
import os
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
build_number = os.environ["BUILD_NUMBER"]
commit_sha = os.environ["COMMIT_SHA"]

service_worker = ROOT / "sw.js"
source = service_worker.read_text(encoding="utf-8")
marker = "__BUILD_ID__"
if marker not in source:
    raise SystemExit(f"Expected {marker} in {service_worker}")
service_worker.write_text(source.replace(marker, build_number), encoding="utf-8")

index_html = ROOT / "index.html"
html_source = index_html.read_text(encoding="utf-8")
if marker not in html_source:
    raise SystemExit(f"Expected {marker} in {index_html}")
index_html.write_text(html_source.replace(marker, build_number), encoding="utf-8")

(ROOT / "build.json").write_text(
    json.dumps({"build": build_number, "commit": commit_sha}, indent=2) + "\n",
    encoding="utf-8",
)
