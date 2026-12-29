"""Collect notice files for the locally built Windows preview, without network access."""
from pathlib import Path
import json
import tomllib
from collections import defaultdict

root=Path(__file__).resolve().parents[1]
modules=next((p/"node_modules" for p in (root,*root.parents) if (p/"node_modules/react/package.json").is_file()), None)
if modules is None:
    raise SystemExit("Install frontend packages before generating notices.")
parts=defaultdict(list)
inventory=[]
def record(path,name,version,license):
    tag=f"{name} {version} ({license})"
    inventory.append(tag)
    for source in path.iterdir():
        if source.is_file() and source.name.lower().startswith(("license","licence","copying","notice","copyright")):
            parts[source.read_text(encoding="utf8",errors="replace").strip()].append(tag)
for name in ("react","react-dom","scheduler","react-icons","motion","motion-dom","motion-utils","framer-motion","tslib","zustand","tailwindcss","vite","rolldown"):
    path=modules/name
    if (path/"package.json").exists():
        info=json.loads((path/"package.json").read_text(encoding="utf8"))
        record(path,name,info["version"],info.get("license","see package"))
for package in tomllib.loads((root.parents[1]/"Cargo.lock").read_text(encoding="utf8"))["package"]:
    if "source" not in package:continue
    name=package["name"]
    version=package["version"]
    path=next((Path.home()/".cargo/registry/src").glob("index.crates.io-*/"+name+"-"+version),None)
    if not path:continue
    info=tomllib.loads((path/"Cargo.toml").read_text(encoding="utf8"))["package"]
    record(path,name,version,info.get("license","see package"))
intro="""Plumi Windows Preview 0.2.1
Third-party software notices

Plumi mascot and theme previews supplied by the project owner.
Platform marks and game artwork remain the property of their respective owners.
Steam library artwork is read at runtime and is not part of this distribution.
Brand icons include Simple Icons (CC0) and Font Awesome brand icons (CC BY 4.0)
via react-icons. See https://simpleicons.org and https://fontawesome.com/license/free
for the original icon collections and https://creativecommons.org/licenses/by/4.0/
for the Creative Commons Attribution license.

Solid interface icons from Ionicons, https://ionic.io/ionicons
The MIT License (MIT)
Copyright (c) 2015-present Ionic (http://ionic.io/)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

This inventory includes packages used only at build time.
Microsoft WebView2 Runtime is supplied by the host PC.

"""
sdk = Path.home()/".nuget/packages/microsoft.web.webview2/1.0.3179.45"
parts[(sdk/"LICENSE.txt").read_text(encoding="utf8")].append("Microsoft.Web.WebView2 1.0.3179.45")
with (root/"NOTICE.txt").open("w",encoding="utf8") as f:
    f.write(intro+"\n".join(sorted(inventory)))
    for text,tags in parts.items():
        f.write("\n\n"+"-"*55+"\n"+"\n".join(tags)+"\n\n"+text+"\n")
print(len(inventory),"packages,",len(parts),"distinct notices")
