# Common hardware

Copy any of these macros into your own code.

## Counterbore

```sculta Counterbored holes
def cbore(d, head, sink, t) = hole(d, t * 4) | add(cyl(head / 2, sink * 2, segs=96) | move(0, 0, t))
part = box(40, 20, 8, z0=0)
  | cut(cbore(3.4, 6, 3.2, 8), at=[(-12, 0, 0), (12, 0, 0)])
```

## Heat-set insert boss

```sculta An insert boss
def boss(od, d, h, deep) = cyl(od / 2, h, segs=96, z0=0) | cut(hole(d, deep * 2) | move(0, 0, h))
part = box(40, 30, 2, z0=0)
  | add(boss(8, 4, 10, 6) | move(0, 0, 1.5))
```

## Snap fit

```sculta A cantilever snap
def snap(len, w, t, barb, lip=1.5) = extrude2d([(0, 0), (len + lip, 0), (len + lip, t), (len, t + barb), (len, t), (0, t)], -w / 2, w / 2) | rot(90, 0, 0)
part = snap(16, 8, 1.8, 1.2)
```

A longer arm flexes more easily. PLA is brittle, so use PETG for snaps you open often.

## Bolt and nut

```sculta A bolt and nut
r = 5
pitch = 1.5
gap = 0.3
bolt = cyl(9, 6, segs=6, z0=0) | add(thread(r - pitch * 0.6, r, pitch, 12) | align_z0(5.8))
nut = cyl(9, 8, segs=6, z0=0)
  | cut(thread(r + gap - pitch * 0.6, r + gap, pitch, 10) | align(z, center, 4))
  | move(24, 0, 0)
```

`thread(root radius, crest radius, pitch, turns)`. Add the gap to both radii of the nut.

## Meshing gears

```sculta A pair of gears
m = 2
z1 = 12
z2 = 24
a = gear(z1, module=m, h=8, z0=0) | cut(hole(5, 40))
b = gear(z2, module=m, h=8, z0=0) | cut(hole(5, 40)) | rot(0, 0, 180 / z2) | move(m * (z1 + z2) / 2, 0, 0)
```

Both gears need the same module. The distance between centers is `m * (z1 + z2) / 2`. When printing, add 0.1–0.2 mm to that distance so they turn more freely.

## D-shaft

```sculta A D-shaft
part = circle2d(4, segs=96) | cut2d(rect2d(8, 8, at=(7, 0))) | extrude2d(0, 20)
```

## O-ring groove

```sculta An O-ring groove
part = cyl(20, 8, segs=128, z0=0) | cut(pipe(15, 13, 4, segs=128) | move(0, 0, 8))
```

Next: [Advanced features](lang-more.html)
