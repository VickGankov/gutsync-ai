import sys, io
import cairosvg
from PIL import Image, ImageDraw
DARK, LIME = '#1d2128', '#d4f53c'
OUT, OG_IN = sys.argv[1], sys.argv[2]

def forkT(cx, cy, H, color=LIME):
    sw = H * 0.17; bar_w = H * 0.80; tw = sw * 0.56
    tine_h = H * 0.20; stem_len = H * 0.49
    total = tine_h + sw + stem_len
    top = cy - total / 2; bt = top + tine_h; bb = bt + sw; sb = bb + stem_len
    L = cx - bar_w / 2; R = cx + bar_w / 2
    d = []
    for i in range(4):
        x = L + i * (bar_w - tw) / 3; r = tw / 2
        d.append(f'M{x:.2f},{bt+sw/2:.2f} L{x:.2f},{top+r:.2f} A{r:.2f},{r:.2f} 0 0 1 {x+tw:.2f},{top+r:.2f} L{x+tw:.2f},{bt+sw/2:.2f} Z')
    rb = sw * 0.5
    d.append(f'M{L:.2f},{bt:.2f} L{R:.2f},{bt:.2f} L{R:.2f},{bb-rb:.2f} A{rb:.2f},{rb:.2f} 0 0 1 {R-rb:.2f},{bb:.2f} '
             f'L{L+rb:.2f},{bb:.2f} A{rb:.2f},{rb:.2f} 0 0 1 {L:.2f},{bb-rb:.2f} Z')
    r = sw / 2; x0 = cx - r
    d.append(f'M{x0:.2f},{bt+sw/2:.2f} L{x0+sw:.2f},{bt+sw/2:.2f} L{x0+sw:.2f},{sb-r:.2f} A{r:.2f},{r:.2f} 0 0 1 {x0:.2f},{sb-r:.2f} Z')
    return f'<path d="{" ".join(d)}" fill="{color}"/>'

def svg(body, S=512):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {S} {S}">{body}</svg>'

# Rounded-square icon (same 512 grid and corner radius as the old favicon.svg), mark 360/512 tall
rounded = svg(f'<rect width="512" height="512" rx="112" fill="{DARK}"/>' + forkT(256, 256, 360))
# Small sizes: mark a bit larger so the tines survive 16-48 px
rounded_small = svg(f'<rect width="512" height="512" rx="112" fill="{DARK}"/>' + forkT(256, 256, 410))
# Full-bleed square (apple-touch: iOS rounds it itself)
full = svg(f'<rect width="512" height="512" fill="{DARK}"/>' + forkT(256, 256, 330))
# Maskable: mark inside the 80% safe circle (radius 204.8 of 512)
mask = svg(f'<rect width="512" height="512" fill="{DARK}"/>' + forkT(256, 256, 280))

def png(s, size, mode='RGBA'):
    b = cairosvg.svg2png(bytestring=s.encode(), output_width=size, output_height=size)
    return Image.open(io.BytesIO(b)).convert(mode)

open(f'{OUT}/favicon.svg', 'w').write(rounded)
png(rounded, 512).save(f'{OUT}/icon-512.png', optimize=True)
png(rounded, 192).save(f'{OUT}/icon-192.png', optimize=True)
png(rounded_small, 48).save(f'{OUT}/favicon-48.png', optimize=True)
png(rounded_small, 32).save(f'{OUT}/favicon-32.png', optimize=True)
ico = [png(rounded_small, s) for s in (16, 32, 48)]
ico[2].save(f'{OUT}/favicon.ico', sizes=[(16,16),(32,32),(48,48)], append_images=ico[:2])
png(full, 180, 'RGB').save(f'{OUT}/apple-touch-icon.png', optimize=True)
png(mask, 512, 'RGB').save(f'{OUT}/icon-maskable-512.png', optimize=True)
png(mask, 192, 'RGB').save(f'{OUT}/icon-maskable-192.png', optimize=True)

# OG image: keep the existing card, swap only the 300x300 icon at (90,165)
og = Image.open(OG_IN).convert('RGB')
x0, y0, S = 90, 165, 300
bg = og.getpixel((5, 5))
ImageDraw.Draw(og).rectangle([x0 - 2, y0 - 2, x0 + S + 2, y0 + S + 2], fill=bg)
icon = png(rounded, S * 4).resize((S, S), Image.LANCZOS)
og.paste(icon, (x0, y0), icon)
og.save(f'{OUT}/og-image.png', optimize=True)
print('done')
