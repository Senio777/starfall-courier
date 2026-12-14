from pathlib import Path
from PIL import Image, ImageDraw

root = Path(__file__).resolve().parent.parent / "public" / "icons"
root.mkdir(parents=True, exist_ok=True)
image = Image.new("RGB", (1024, 1024), "#102e33")
d = ImageDraw.Draw(image)
d.ellipse((220, 700, 810, 824), fill="#173b37")
d.polygon([(512, 412), (310, 735), (727, 735)], fill="#a5dbb4")
d.polygon([(512, 412), (512, 735), (727, 735)], fill="#6ca786")
d.ellipse((392, 305, 626, 553), fill="#f4e0b6")
d.ellipse((437, 405, 459, 427), fill="#203936")
d.ellipse((550, 405, 572, 427), fill="#203936")
d.polygon([(286, 354), (529, 179), (739, 354)], fill="#82b491")
d.ellipse((264, 307, 760, 400), fill="#b4dfb4")
d.line([(559, 216), (617, 117), (666, 138)], fill="#d3c99a", width=12)
d.ellipse((641, 115, 691, 165), fill="#ffdb88")
d.rounded_rectangle((267, 578, 366, 727), radius=20, fill="#d4af75")
d.rounded_rectangle((281, 598, 352, 707), radius=11, fill="#ffe5a1")
d.rounded_rectangle((650, 529, 778, 683), radius=26, fill="#c79d6a")
for size, name in [(180,"apple-touch-icon.png"),(192,"icon-192.png"),(512,"icon-512.png"),(512,"maskable-512.png")]:
    image.resize((size, size), Image.Resampling.LANCZOS).save(root / name, optimize=True)
    print(name)
