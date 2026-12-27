# 常用五金件

下面的宏可以直接复制到自己的代码里使用。

## 沉头孔

```sculta 沉头孔
def cbore(d, head, sink, t) = hole(d, t * 4) | add(cyl(head / 2, sink * 2, segs=96) | move(0, 0, t))
part = box(40, 20, 8, z0=0)
  | cut(cbore(3.4, 6, 3.2, 8), at=[(-12, 0, 0), (12, 0, 0)])
```

## 热熔螺母柱

```sculta 热熔螺母柱
def boss(od, d, h, deep) = cyl(od / 2, h, segs=96, z0=0) | cut(hole(d, deep * 2) | move(0, 0, h))
part = box(40, 30, 2, z0=0)
  | add(boss(8, 4, 10, 6) | move(0, 0, 1.5))
```

## 卡扣

```sculta 悬臂卡扣
def snap(len, w, t, barb, lip=1.5) = extrude2d([(0, 0), (len + lip, 0), (len + lip, t), (len, t + barb), (len, t), (0, t)], -w / 2, w / 2) | rot(90, 0, 0)
part = snap(16, 8, 1.8, 1.2)
```

臂越长越有弹性。PLA 较脆，常拆装的卡扣建议用 PETG。

## 螺丝和螺母

```sculta 螺丝与螺母
r = 5
pitch = 1.5
gap = 0.3
bolt = cyl(9, 6, segs=6, z0=0) | add(thread(r - pitch * 0.6, r, pitch, 12) | align_z0(5.8))
nut = cyl(9, 8, segs=6, z0=0)
  | cut(thread(r + gap - pitch * 0.6, r + gap, pitch, 10) | align(z, center, 4))
  | move(24, 0, 0)
```

`thread(牙底半径, 牙顶半径, 螺距, 圈数)`。螺母的两个半径都要加上间隙。

## 啮合的齿轮

```sculta 一对齿轮
m = 2
z1 = 12
z2 = 24
a = gear(z1, module=m, h=8, z0=0) | cut(hole(5, 40))
b = gear(z2, module=m, h=8, z0=0) | cut(hole(5, 40)) | rot(0, 0, 180 / z2) | move(m * (z1 + z2) / 2, 0, 0)
```

两个齿轮的模数必须相同，中心距是 `m * (z1 + z2) / 2`。打印时可以把中心距加大 0.1～0.2 mm，转起来更顺。

## D 形轴

```sculta D 形轴
part = circle2d(4, segs=96) | cut2d(rect2d(8, 8, at=(7, 0))) | extrude2d(0, 20)
```

## O 型圈槽

```sculta O 型圈槽
part = cyl(20, 8, segs=128, z0=0) | cut(pipe(15, 13, 4, segs=128) | move(0, 0, 8))
```

下一篇：[进阶功能](lang-more.html)
