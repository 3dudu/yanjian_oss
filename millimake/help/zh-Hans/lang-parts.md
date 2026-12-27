# 多个零件与外观

## 每个名字是一个零件

```sculta 盒子和盖子
w = 60  # [30..120, step=1] mm: 宽度
gap = 0.2  # [0..0.6, step=0.05] mm: 配合间隙
wall = 2
body = box(w, 40, 20, z0=0) | bevel(vertical, 5, segs=6) | shell(wall, open_top=true)
_lip = box(w - 2 * (wall + gap), 40 - 2 * (wall + gap), 4, z0=0) | bevel(vertical, 3, segs=6)
lid = box(w, 40, wall, z0=0)
  | bevel(vertical, 5, segs=6)
  | add(_lip | move(0, 0, wall - 0.5))
  | move(0, 50, 0)
```

导出时，所有零件会放进同一个文件，切片软件里可以分开摆放。零件之间不要重叠，否则“检查”页会提示。

不再需要的零件用 `del("名字")` 去掉。同一个名字再次赋值，会替换掉原来的零件：`part = part | move(10, 0, 0)`。

## 对齐

- `align(x, center, 0)`：让零件在 X 方向居中。第二项可以是 `min`、`center`、`max`。
- `align_z0(0)`：底面落到高度 0。
- `on(底座)`：放到另一个零件的顶面上；`on(底座, gap=2)` 再抬高 2 mm，负数则沉进去。

```sculta 放到顶面
base = box(40, 40, 10, z0=0)
knob = cyl(8, 12, segs=96) | on(base, gap=2)
```

`size_x(零件)`、`size_y(零件)`、`size_z(零件)` 可以取出尺寸，用在后面的计算里。

## 文字

```sculta 刻字铭牌
part = rect2d(70, 24, r=5, segs=8) | extrude2d(0, 3)
part = part | cut(text3d("言件", height=12, depth=2, font="cn.ttf") | on(part, gap=-1))
```

中文必须写 `font="cn.ttf"`，字库包含 6700 多个常用汉字。`height` 是字高，`depth` 是厚度。

## 颜色和材质

颜色的三个数字是红、绿、蓝，范围 0～1：

```sculta 上色
part = sphere(15, segs=96) | align_z0(0) | color(0.16, 0.42, 0.85)
cap = box(30, 30, 6, z0=0) | color(0.95, 0.52, 0.13, faces=top) | move(40, 0, 0)
```

`mat("名称", color=(r, g, b), metallic=0.9, roughness=0.25)` 可以做出金属质感。颜色和材质只影响显示和 GLB 等格式，不改变打印尺寸。

下一篇：[常用五金件](lang-hardware.html)
