#!/bin/bash
# Refreshes browser-extension/gate/builtin/sites.txt from StevenBlack's porn-only hosts list.
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp)
curl -fsSL https://raw.githubusercontent.com/StevenBlack/hosts/master/alternates/porn-only/hosts -o "$tmp"
python3 - "$tmp" browser-extension/gate/builtin/sites.txt <<'PY'
import sys
src, out = sys.argv[1], sys.argv[2]
s = set()
for l in open(src, encoding="utf-8", errors="ignore"):
    if l.startswith("0.0.0.0 "):
        d = l.split()[1].lower()
        if d.startswith("www."): d = d[4:]
        if d and d != "0.0.0.0": s.add(d)
keep = sorted(d for d in s if not any(".".join(d.split(".")[i:]) in s for i in range(1, len(d.split(".")) - 1)))
open(out, "w").write("\n".join(keep) + "\n")
print(len(keep), "domains")
PY
rm -f "$tmp"
