"""从 Noto Sans SC 生成立体字用的字库 cn.ttf 和可用字符表 cn.txt。

结果已入库，只有换字体或引擎字形代码变化时才需要重新运行：
  python3 -m venv v && v/bin/pip install fonttools==4.* skia-pathops shapely
  v/bin/python build.py NotoSansSC[wght].ttf     # 来自 github.com/google/fonts/ofl/notosanssc
"""
import subprocess, sys, tempfile
from pathlib import Path
from fontTools import subset
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont
from fontTools.ttLib.removeOverlaps import removeOverlaps
from fontTools.varLib.instancer import instantiateVariableFont
from shapely.geometry import Polygon
from shapely.ops import unary_union

here = Path(__file__).parent
hanzi = "".join(bytes([a, b]).decode("gb2312") for a in range(0xB0, 0xF8) for b in range(0xA1, 0xFF) if not (a == 0xD7 and b > 0xF9))
# 引号和反斜杠会打断脚本中的字符串，不收
chars = hanzi + "".join(chr(c) for c in range(32, 127) if chr(c) not in '"\\') + "，。！？、：；（）《》“”‘’—…·°±×φΦ"

font = instantiateVariableFont(TTFont(sys.argv[1]), {"wght": 500})
opt = subset.Options(hinting=False, layout_features=[], notdef_outline=True)
opt.drop_tables += ["GSUB", "GPOS", "GDEF", "vhea", "vmtx", "VORG", "BASE", "STAT"]
sub = subset.Subsetter(opt); sub.populate(text=chars); sub.subset(font)
removeOverlaps(font, ignoreErrors=True)
cmap = font.getBestCmap()


def failing():
    with tempfile.TemporaryDirectory() as d:
        font.save(f"{d}/f.ttf"); Path(f"{d}/c.txt").write_text("".join(chars))
        return subprocess.run(["node", here / "check.mjs", f"{d}/f.ttf", f"{d}/c.txt", *sys.argv[2:3]], check=True, capture_output=True, text=True).stdout


def rings(glyph, steps=6):
    pen = DecomposingRecordingPen(font.getGlyphSet()); font.getGlyphSet()[glyph].draw(pen)
    out, cur = [], []
    for op, pts in pen.value:
        if op == "moveTo": cur = [pts[0]]
        elif op == "lineTo": cur.append(pts[0])
        elif op == "qCurveTo":
            off, end = list(pts[:-1]), pts[-1]
            if end is None:  # 整圈都是控制点
                end = ((off[-1][0] + off[0][0]) / 2, (off[-1][1] + off[0][1]) / 2); cur = [end]
            for i, c in enumerate(off):
                p0, p2 = cur[-1], end if i == len(off) - 1 else ((c[0] + off[i + 1][0]) / 2, (c[1] + off[i + 1][1]) / 2)
                for k in range(1, steps + 1):
                    t = k / steps
                    cur.append(tuple((1 - t) ** 2 * p0[j] + 2 * (1 - t) * t * c[j] + t * t * p2[j] for j in (0, 1)))
        elif op in ("closePath", "endPath") and len(cur) > 2: out.append(cur)
    return out


def separate(glyph, gap):
    """把笔画内缩 gap（字身为 1000），让只在一点相接的轮廓分开；写回为折线"""
    shape = Polygon()
    for r in rings(glyph): shape = shape.symmetric_difference(Polygon(r).buffer(0))  # 奇偶填充
    shape = unary_union(shape).buffer(-gap, join_style=2).simplify(0.8)
    pen = TTGlyphPen(None)
    for poly in getattr(shape, "geoms", [shape]):
        if poly.area < 60: continue
        for ring, cw in [(poly.exterior, True), *((h, False) for h in poly.interiors if Polygon(h).area > 60)]:
            pts = [tuple(round(v) for v in p) for p in ring.coords[:-1]]
            if ring.is_ccw == cw: pts.reverse()
            pen.moveTo(pts[0]); [pen.lineTo(p) for p in pts[1:]]; pen.closePath()
    font["glyf"][glyph] = pen.glyph()


bad = failing(); print("合并笔画后失败", len(bad), bad)
original = {c: font["glyf"][cmap[ord(c)]] for c in bad}
for gap in (2, 3, 4, 6):
    if not bad: break
    for c in bad:
        font["glyf"][cmap[ord(c)]] = original[c]; separate(cmap[ord(c)], gap)
    bad = failing(); print(f"内缩 {gap} 后仍失败", len(bad), bad)
usable = "".join(sorted(set(chars) - set(bad)))
font.save(here / "cn.ttf"); (here / "cn.txt").write_text(usable)
print("可用", len(usable), "一级字缺", [c for c in hanzi[:3755] if c in bad])
