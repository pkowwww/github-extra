#!/usr/bin/env python3
import os, struct, zlib

def png_chunk(ctype, data):
    return struct.pack('>I', len(data)) + ctype + data + struct.pack('>I', zlib.crc32(ctype + data) & 0xffffffff)

def write_png(path, width, height, rgba):
    raw = bytearray()
    stride = width * 4
    for y in range(height):
        raw.append(0)
        raw.extend(rgba[y * stride:(y + 1) * stride])
    ihdr = struct.pack('>IIBBBBB', width, height, 8, 6, 0, 0, 0)
    png = b'\x89PNG\r\n\x1a\n' + png_chunk(b'IHDR', ihdr) + png_chunk(b'IDAT', zlib.compress(bytes(raw), 9)) + png_chunk(b'IEND', b'')
    with open(path, 'wb') as f:
        f.write(png)

def draw_icon(size, out_path):
    ss = 4
    W = size * ss
    bg = (13, 17, 23, 255)
    border = (63, 185, 80, 255)
    glyph = (63, 185, 80, 255)

    def in_rounded_rect(x, y, margin, radius):
        x0, y0 = margin, margin
        x1, y1 = W - margin, W - margin
        if x < x0 or y < y0 or x >= x1 or y >= y1:
            return False
        cx = min(max(x, x0 + radius), x1 - radius)
        cy = min(max(y, y0 + radius), y1 - radius)
        return (x - cx) ** 2 + (y - cy) ** 2 <= radius ** 2

    def dist_seg(px, py, ax, ay, bx, by):
        dx, dy = bx - ax, by - ay
        if dx == 0 and dy == 0:
            return ((px - ax) ** 2 + (py - ay) ** 2) ** 0.5
        t = ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)
        t = max(0.0, min(1.0, t))
        cx, cy = ax + t * dx, ay + t * dy
        return ((px - cx) ** 2 + (py - cy) ** 2) ** 0.5

    border_w = W * 0.045
    stroke_w = W * 0.055
    g1 = (W * 0.27, W * 0.28, W * 0.50, W * 0.50)
    g2 = (W * 0.50, W * 0.50, W * 0.27, W * 0.72)
    g3 = (W * 0.58, W * 0.72, W * 0.74, W * 0.72)

    big = bytearray(W * W * 4)
    margin = W * 0.02
    radius = W * 0.22

    for y in range(W):
        for x in range(W):
            px, py = x + 0.5, y + 0.5
            c = (0, 0, 0, 0)
            if in_rounded_rect(px, py, margin, radius):
                c = bg
                inner_m = margin + border_w
                if not in_rounded_rect(px, py, inner_m, max(1.0, radius - border_w)):
                    c = border
                d = min(
                    dist_seg(px, py, *g1),
                    dist_seg(px, py, *g2),
                    dist_seg(px, py, *g3),
                )
                if d <= stroke_w:
                    c = glyph
            idx = (y * W + x) * 4
            big[idx:idx + 4] = bytes(c)

    out = bytearray(size * size * 4)
    for y in range(size):
        for x in range(size):
            r = g = b = a = 0
            for dy in range(ss):
                for dx in range(ss):
                    i = ((y * ss + dy) * W + (x * ss + dx)) * 4
                    r += big[i]; g += big[i + 1]; b += big[i + 2]; a += big[i + 3]
            n = ss * ss
            oi = (y * size + x) * 4
            out[oi:oi + 4] = bytes((r // n, g // n, b // n, a // n))

    write_png(out_path, size, size, out)

if __name__ == '__main__':
    base = os.path.join(os.path.dirname(__file__), '..', 'src', 'icons')
    os.makedirs(base, exist_ok=True)
    for s in (48, 96, 128):
        draw_icon(s, os.path.join(base, f'icon-{s}.png'))
    print('Icons generated.')
