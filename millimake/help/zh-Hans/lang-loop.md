# 循环与条件

## 用循环生成一串位置

```sculta 一圈孔
n = 6  # [3..16, step=1] : 孔数
part = cyl(30, 6, segs=128, z0=0)
  | cut(hole(5, 20), at=[(20 * cos(2 * pi * i / n), 20 * sin(2 * pi * i / n), 0) for i in range(n)])
```

`[式子 for i in range(n)]` 会让 `i` 依次取 0、1、2 … n-1。三角函数用弧度，`pi / 180` 可以把度数换成弧度。

## 重复整个零件

规则排列用 `array` 和 `radial` 更简单：

```sculta 直线与环形阵列
part = box(6, 6, 12, z0=0)
  | array(4, step=(10, 0, 0))
_post = cyl(3, 12, segs=48, z0=0)
ring = _post | radial(8, r=24) | move(60, 0, 0)
```

## 按条件取舍

在循环后面加 `if` 可以跳过一部分，`甲 if 条件 else 乙` 用来二选一：

```sculta 有大有小的格子
part = box(70, 30, 4, z0=0)
  | cut([cyl(5 if i % 2 == 0 else 3, 20, segs=48, at=((i - 2) * 13, 0, 0)) for i in range(5)])
```

可用的运算有 `+ - * /`、`//`（整除）、`%`（取余）、比较和 `and or not`，函数有 `sqrt sin cos tan asin acos atan atan2 abs min max floor ceil`。

## 数量限制

一次循环、一个 `at` 列表最多 512 项；更多时分成几句写。

下一篇：[自定义宏](lang-macro.html)
