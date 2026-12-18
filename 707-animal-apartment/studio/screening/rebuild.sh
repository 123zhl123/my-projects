#!/bin/sh
# Use existing rushes, never change the release copy, never submit new generations.
set -eu
cd "$(dirname "$0")/.."
here="$PWD"
dest="$(mktemp -d "$here/screening/rebuild.XXXXXXXX")"
echo "$dest"
mkdir "$dest/screening" "$dest/soundstage"
for name in local-media lab preprod; do ln -s "$here/$name" "$dest/$name"; done
cp "$here"/screening/*.py "$here"/screening/*.json "$here"/screening/retime.csv "$dest/screening/"
cp "$here/soundstage/foley.py" "$dest/soundstage/"
cd "$dest"
py=lab/sound-env/bin/python
"$py" -B soundstage/foley.py screening/sound02 --retime screening/retime.csv --edits screening/edits.json
"$py" -B screening/remix.py
"$py" -B screening/conform.py v3
"$py" -B screening/caption.py v3
(
 cd screening/v3
 ../../lab/sound-env/bin/otiotool -i 707.otio --verify-media --verify-ranges --list-clips >otio-check.txt
 ffmpeg -hide_banner -nostats -i 707-trial.mp4 -vf 'freezedetect=n=-48dB:d=0.45,blackdetect=d=0.2:pix_th=0.08' -af 'ebur128=peak=true:framelog=verbose' -f null - >qc.log 2>&1
)
"$py" -B screening/audit.py v3
shasum -a 256 screening/v3/707-trial.mp4 "$here/screening/v3/707-trial.mp4"
