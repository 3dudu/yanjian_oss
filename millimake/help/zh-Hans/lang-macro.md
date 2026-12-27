# 自定义宏

同一种结构要用好几次时，用 `def` 起个名字，之后像内置形状一样使用。

```sculta 带孔的支脚
def foot(d, h, screw=3.4) = cyl(d / 2, h, segs=64, z0=0) | cut(hole(screw, h * 4))
part = foot(12, 8)
b = foot(16, 12, screw=4.5) | move(24, 0, 0)
```

- `def` 只能写成一个式子，等号右边就是结果。
- 参数可以有默认值，调用时按名字覆盖。
- 宏里可以调用别的宏，也可以用前面定义过的变量。

`hole(d, h)` 就是应用自动加上的一个宏，它会加上孔径补偿，所以不需要自己定义。

## 立柱加筋

```sculta 带三角筋的立柱
def gusset(len, h, t) = extrude2d([(0, 0), (len, 0), (0, h)], -t / 2, t / 2) | rot(90, 0, 0)
part = box(50, 50, 4, z0=0)
  | add(cyl(6, 30, segs=64, z0=0))
  | add(gusset(16, 20, 3) | move(4, 0, 3))
  | add(gusset(16, 20, 3) | move(4, 0, 3) | rot(0, 0, 120))
  | add(gusset(16, 20, 3) | move(4, 0, 3) | rot(0, 0, 240))
```

下一篇：[多个零件与外观](lang-parts.html)
