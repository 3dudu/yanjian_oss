# 进阶功能

## 变形

```sculta 扭转的柱子
part = box(16, 16, 60, z0=0) | deform("twist", axis=z, angle=90, subdivs=24)
```

| 写法 | 效果 |
|---|---|
| `deform("bend", axis=x, angle=90)` | 沿 X 走向弯曲；`axis` 是零件的长边方向 |
| `deform("twist", axis=z, angle=90)` | 绕轴扭转 |
| `deform("taper", axis=z, factor=-0.5)` | 顶部缩小一半；正数是放大 |
| `deform("shear", axis=z, angle=15, dir=x)` | 向一侧倾斜 |
| `deform("curve", path=曲线, axis=x)` | 沿曲线弯曲 |
| `deform("noise", amount=0.5, scale=0.1)` | 表面起伏，先用 `subsurf` 加密网格 |

`deform("lattice", corners=[八个点])` 通过移动外框的八个角来变形，点的顺序是先变 X，再变 Y，最后变 Z：

```sculta 晶格变形
part = box(20, 20, 20) | subsurf(levels=2, crease=true)
  | deform("lattice", corners=[(-10,-10,-10), (10,-10,-10), (-10,10,-10), (10,10,-10), (-4,-10,10), (16,-10,10), (-4,10,10), (16,10,10)])
```

## 圆滑过渡

`smooth_add(另一个零件, 过渡大小)` 让接缝平滑，`smooth_cut` 和 `smooth_intersect` 同理。结果由小格重新生成，`voxel_size` 越小越精细，也越慢：

```sculta 圆滑合并
part = box(30, 30, 16, z0=0) | smooth_add(cyl(8, 36, segs=96, z0=0), 5, voxel_size=0.8)
```

## NURBS 曲线

```sculta 光滑的藤条
_path = nurbs([(0, 0, 0), (20, 10, 10), (40, -10, 20), (60, 0, 5)], degree=3, segs=48)
part = tube(_path, r=3)
```

## 断言：让代码自己检查

`assert` 后面的条件不成立时，会报错并停止，适合保证零件之间留够间隙：

```sculta 检查间隙
a = box(20, 20, 10, z0=0)
b = box(20, 20, 10, z0=0) | move(20.4, 0, 0)
assert clearance(a, b) >= 0.3, "两个零件太近"
```

## 处理导入的模型

- `load("文件名")` 读取随项目导入的文件；外壳互相重叠时加上 `union=true`。
- `repair()` 修补小破洞，`remesh(voxel_size=0.8)` 重新生成整个表面，`decimate(ratio=0.5)` 把面数减半。
- `bisect(normal=(0, 0, 1), offset=10)` 在高度 10 切开，留下下半部分。

## 只影响显示的功能

`smooth(角度)`、`flat()` 控制明暗过渡；`unwrap()` 展开 UV、`tangents()` 生成切线、`vcolor()` 按高度渐变上色。它们写进 GLB 文件，供渲染软件使用，与打印无关。

全部语句见[速查](reference.html)。
