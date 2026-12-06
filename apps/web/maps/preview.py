"""Render the offline illustration of the public Saúde extract (requires Pillow)."""
from math import atan2, degrees, dist
from PIL import Image, ImageDraw, ImageFont
from extract import BOUNDS, HERE, features

WIDTH, HEIGHT = 1200, 1146
west, south, east, north = BOUNDS


def project(point):
    lon, lat = point
    return (round((lon - west) / (east - west) * WIDTH),
            round((north - lat) / (north - south) * HEIGHT))


def draw_preview():
    image = Image.new("RGB", (WIDTH, HEIGHT), "#e9efe9")
    draw = ImageDraw.Draw(image)
    roads = []
    for _, feature in features():
        if not feature:
            continue
        kind = feature["properties"]["kind"]
        geometry = feature["geometry"]["coordinates"]
        if kind == "road":
            roads.append((feature["properties"]["name"], [project(p) for p in geometry]))
        elif kind in ("building", "green", "water"):
            fill = {"building": "#dce2dd", "green": "#c4dcbf", "water": "#b6d7e5"}[kind]
            draw.polygon([project(p) for p in geometry[0]], fill)

    for color, width in (("#cbd6d1", 14), ("#ffffff", 11)):
        for name, road in roads:
            draw.line(road, fill=color, width=width if name else width // 2, joint="curve")

    font = ImageFont.truetype("DejaVuSans.ttf", 14)
    occupied = []
    for name, road in sorted(roads, key=lambda r: -sum(dist(a, b) for a, b in zip(r[1], r[1][1:]))):
        if not name:
            continue
        a, b = max(zip(road, road[1:]), key=lambda pair: dist(*pair))
        x, y = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
        if not (70 < x < WIDTH - 70 and 15 < y < HEIGHT - 15):
            continue
        if any(dist((x, y), p) < 130 for p in occupied):
            continue
        angle = degrees(atan2(b[1] - a[1], b[0] - a[0]))
        angle = (angle + 90) % 180 - 90
        text = Image.new("RGBA", (round(font.getlength(name)) + 8, 24))
        ImageDraw.Draw(text).text((4, 2), name, font=font, fill="#63756f", stroke_width=2, stroke_fill="#f8faf7")
        text = text.rotate(-angle, Image.Resampling.BICUBIC, expand=True)
        image.paste(text, (round(x - text.width / 2), round(y - text.height / 2)), text)
        occupied.append((x, y))
    image.save(HERE.parent / "public/maps/saude-preview.webp", quality=85, method=6)


if __name__ == "__main__":
    draw_preview()
