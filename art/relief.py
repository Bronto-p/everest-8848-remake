"""Pack the raw surface map from scripts/mountain.ts: slope normal in RG and snow cover in B, sky openness in its own small image."""
import sys, numpy as np
from PIL import Image
raw = np.fromfile(sys.argv[1], np.uint8).reshape(2048, 2048, 4)
Image.fromarray(raw[..., :3], 'RGB').save('public/art/massif.webp', quality=80, method=4)
Image.fromarray(raw[..., 3], 'L').resize((1024, 1024), Image.LANCZOS).save('public/art/massif-open.webp', quality=70, method=4)
