#!/bin/bash
set -eu
cd "$(dirname "$0")"
source env.sh
python fetch.py
for name in original S02 S23; do python encode.py "$name"; done
for seed in 707 708 709 710 711 712 713 714; do
 shot=S02
 frames=49
 if [[ $seed == 707 ]]; then frames=25; fi
 if [[ $seed == 712 ]]; then shot=S23; fi
 python infer.py "$shot" "$seed" "$frames"
 python review.py "$shot-$seed-$frames"
done
python infer.py S23 713 49
python review.py S23-713-49
