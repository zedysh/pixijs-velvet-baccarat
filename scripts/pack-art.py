#!/usr/bin/env python3
"""Turn the studio render (blender/studio.py) into game assets.

    python3 scripts/pack-art.py [art]

studio.png  -> src/assets/studio.webp (1536 px) and studio-sm.webp (768 px, phones and Lite)
layout.json -> src/assets/layout.json (the card places, as fractions of the picture)
"""
import os, shutil, sys
from PIL import Image

SRC = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), '..', 'art')
OUT = os.path.join(os.path.dirname(__file__), '..', 'src', 'assets')
os.makedirs(OUT, exist_ok=True)

studio = Image.open(os.path.join(SRC, 'studio.png')).convert('RGB')
studio.save(os.path.join(OUT, 'studio.webp'), quality=80, method=6)
studio.resize((studio.width // 2, studio.height // 2), Image.LANCZOS).save(os.path.join(OUT, 'studio-sm.webp'), quality=78, method=6)
shutil.copyfile(os.path.join(SRC, 'layout.json'), os.path.join(OUT, 'layout.json'))
for f in ('studio.webp', 'studio-sm.webp', 'layout.json'):
    print(f, round(os.path.getsize(os.path.join(OUT, f)) / 1024, 1), 'KB')
