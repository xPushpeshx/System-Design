#!/usr/bin/env bash
# Usage: bash tools/check.sh "ids=url-shortener,pastebin"   or  "ids=all&concepts=1"   add "&urls=1" to list source links
D="$(cd "$(dirname "$0")/.." && pwd -W | sed 's/ /%20/g')"
T="$(mktemp -d)"
"/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" --headless --disable-gpu --no-first-run --user-data-dir="$(cygpath -w "$T")" --allow-file-access-from-files --virtual-time-budget=20000 --dump-dom "file:///$D/tools/validate.html?$1" 2>/dev/null | sed -n '/<pre/,/END/p' | sed 's/<[^>]*>//g;s/&gt;/>/g;s/&lt;/</g;s/&amp;/\&/g'
rm -rf "$T" 2>/dev/null
exit 0
