#!/bin/sh
set -eu
cd "$(dirname "$0")"
py=../lab/sound-env/bin/python
"$py" -B edit.py test
"$py" -B edit.py dub
"$py" -B edit.py dub
"$py" -B verify.py
