from PIL import Image, ImageDraw
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PUBLIC = os.path.join(ROOT, "public")


def draw_icon(size: int) -> Image.Image:
    # Supersample 4x for crisp antialiasing
    scale = 4
    S = size * scale
    img = Image.new("RGBA", (S, S), (38, 37, 34, 255))  # #262522 solid opaque (great for iOS!)
    draw = ImageDraw.Draw(img)

    # Inner Chess.com green square
    pad = int(S * 0.09)
    radius = int(S * 0.16)
    draw.rounded_rectangle(
        [pad, pad, S - pad, S - pad],
        radius=radius,
        fill=(118, 150, 86, 255),  # #769656
    )

    cream = (238, 238, 210, 255)  # #eeeed2
    outline = (38, 37, 34, 255)
    lw = max(2, int(S * 0.036))

    cx = S / 2

    # Subtle bottom pedestal / base
    base_y1 = int(S * 0.74)
    base_y2 = int(S * 0.82)
    draw.rounded_rectangle(
        [int(cx - S * 0.23), base_y1, int(cx + S * 0.23), base_y2],
        radius=int(S * 0.035),
        fill=cream,
        outline=outline,
        width=lw,
    )

    # Pawn body trapezoid
    body_pts = [
        (cx - S * 0.11, S * 0.44),
        (cx + S * 0.11, S * 0.44),
        (cx + S * 0.19, base_y1 + lw * 0.2),
        (cx - S * 0.19, base_y1 + lw * 0.2),
    ]
    draw.polygon(body_pts, fill=cream)
    draw.line(body_pts + [body_pts[0]], fill=outline, width=lw, joint="curve")

    # Collar ring
    draw.rounded_rectangle(
        [int(cx - S * 0.155), int(S * 0.41), int(cx + S * 0.155), int(S * 0.475)],
        radius=int(S * 0.03),
        fill=cream,
        outline=outline,
        width=lw,
    )

    # Pawn head circle
    hr = S * 0.135
    hy = S * 0.31
    draw.ellipse(
        [cx - hr, hy - hr, cx + hr, hy + hr],
        fill=cream,
        outline=outline,
        width=lw,
    )

    # Redraw base on top cleanly for crisp seam
    draw.rounded_rectangle(
        [int(cx - S * 0.23), base_y1, int(cx + S * 0.23), base_y2],
        radius=int(S * 0.035),
        fill=cream,
        outline=outline,
        width=lw,
    )

    out = img.resize((size, size), Image.Resampling.LANCZOS)
    return out.convert("RGB")


def main():
    os.makedirs(PUBLIC, exist_ok=True)
    for filename, sz in [
        ("apple-touch-icon.png", 180),
        ("icon-192.png", 192),
        ("icon-512.png", 512),
    ]:
        path = os.path.join(PUBLIC, filename)
        draw_icon(sz).save(path, format="PNG", optimize=True)
        print(f"Generated {path} ({sz}x{sz})")


if __name__ == "__main__":
    main()
