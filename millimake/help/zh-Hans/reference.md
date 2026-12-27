# 速查

单位为毫米和度，三角函数用弧度。`at=(x, y, z)` 指定中心，`z0=` 指定底面高度，`rot=(x, y, z)` 指定角度，适用于所有基本形状。

## 基本形状

| 语句 | 形状 |
|---|---|
| `box(宽, 深, 高)` | 长方体 |
| `cyl(半径, 高, segs=96)` | 圆柱；`segs=6` 是六棱柱 |
| `cone(底半径, 顶半径, 高, segs=96)` | 圆锥、圆台 |
| `sphere(半径, segs=96)` | 球 |
| `ellipsoid(半宽, 半深, 半高)` | 椭球 |
| `capsule(半径, 直段长)` | 胶囊 |
| `torus(环半径, 管半径, segs=96)` | 圆环 |
| `pipe(外半径, 内半径, 高)` | 管 |
| `gear(齿数, module=模数, h=厚)` | 齿轮；`helix=` 斜齿，`internal=true` 内齿 |
| `thread(牙底半径, 牙顶半径, 螺距, 圈数)` | 螺纹 |
| `text3d("字", height=高, depth=厚, font="cn.ttf")` | 立体文字 |
| `hole(直径, 长)` | 带补偿的打孔刀具，以原点为中心 |

## 平面图形与曲线

| 语句 | 说明 |
|---|---|
| `rect2d(宽, 高, r=圆角)` | 矩形 |
| `circle2d(半径)`、`ellipse2d(半宽, 半高)` | 圆、椭圆 |
| `slot2d(长, 宽)`、`regpoly2d(边数, 半径)` | 长圆孔、正多边形 |
| `fillet2d(r)`、`chamfer2d(d)`、`offset2d(d)` | 圆角、倒角、整体外扩 |
| `union2d(b)`、`cut2d(b)`、`intersect2d(b)` | 组合 |
| `extrude2d(z0, z1)` | 拉伸 |
| `revolve([(r, z), …])` | 旋转成形 |
| `loft([(z, 截面), …])` | 放样 |
| `bezier([点, …])`、`nurbs([点, …])` | 空间曲线 |
| `tube(曲线, r=)`、`sweep(截面, 曲线)` | 沿曲线成形 |

## 组合与加工

| 语句 | 说明 |
|---|---|
| `add(b)`、`cut(b)`、`intersect(b)` | 合并、切除、相交；前两个可加 `at=[…]` |
| `smooth_add(b, r)` | 圆滑合并 |
| `hull(a, b)` | 包裹 |
| `bevel(边, 大小, segs=)` | 倒角、圆角。边：`sharp` `vertical` `top_rim` `bottom_rim` |
| `shell(壁厚, open_top=true)` | 抽壳 |
| `extrude(面, 长)`、`inset(面, 边距, depth=)` | 拉伸面、内缩面。面：`top` `bottom` `front` `back` `left` `right` |
| `subsurf(levels=1)` | 细分平滑 |

## 摆放与阵列

| 语句 | 说明 |
|---|---|
| `move(x, y, z)`、`rot(x, y, z)`、`scale(x, y, z)` | 移动、旋转、缩放 |
| `mirror(x)` | 镜像并保留原件；`union=false` 只留翻转后的 |
| `array(数量, step=(x, y, z))` | 直线阵列 |
| `radial(数量, r=半径, axis=z)` | 环形阵列 |
| `align(轴, min\|center\|max, 值)`、`align_z0(0)` | 对齐、落到平台 |
| `on(底座, gap=0)` | 放到另一个零件的顶面 |

## 网格与外观

| 语句 | 说明 |
|---|---|
| `bisect(normal=, offset=)` | 平面切断 |
| `decimate(ratio=0.5)`、`remesh(voxel_size=)`、`repair()` | 减面、重建、修复 |
| `color(r, g, b)`、`mat("名", color=, metallic=, roughness=)` | 颜色、材质；`faces=top` 只给一个面 |

## 上限

- 单次计算 10 秒，单个零件 20 万个面。
- 循环和列表每次最多 512 项；阵列最多 256 个。
- 圆角段数 `segs` 1～8；旋转成形和管 3～128。
- 导入的文件最大 32 MB。
