# Sketches and curves

Drawing a flat outline and turning it into a solid is the most common way to make irregular parts.

## Extrude: a flat shape with thickness

```sculta A rounded plate with a slot
part = rect2d(60, 40, r=6, segs=12)
  | cut2d(slot2d(24, 8))
  | extrude2d(0, 5)
```

`extrude2d(start height, end height)`. The ready-made shapes are `rect2d`, `circle2d`, `ellipse2d`, `slot2d` and `regpoly2d`. Combine them with `union2d`, `cut2d` and `intersect2d`.

You can also list each corner, counterclockwise:

```sculta An L bracket
part = extrude2d([(0, 0), (40, 0), (40, 4), (4, 4), (4, 30), (0, 30)], -15, 15)
  | rot(90, 0, 0)
```

## Revolve: vases, knobs and wheels

Write the right half of the outline as `(radius, height)` pairs. It is spun around the vertical axis:

```sculta A knob
part = revolve([(0, 0), (15, 0), (15, 6), (12, 8), (12, 16), (10, 18), (0, 18)], segs=96)
```

## Loft: blend one section into another

```sculta Square to round
part = loft([(0, rect2d(40, 40)), (30, circle2d(12, segs=96))], segs=96)
```

Each item is `(height, section)`. You can use more than two.

## Follow a curve: pipes and handles

`bezier` draws a smooth curve from a few control points, and `tube` runs a round bar along it:

```sculta A bent pipe
_path = bezier([(0, 0, 0), (0, 0, 40), (50, 0, 0), (50, 0, 40)], segs=48)
part = tube(_path, r=5)
```

For sections that aren’t round, use `sweep`:

```sculta A flat handle
_path = bezier([(0, 0, 0), (0, 0, 40), (50, 0, 40), (50, 0, 0)], segs=48)
part = sweep(rect2d(4, 12, r=1.5), _path)
```

Names that start with an underscore are intermediate results. They don’t become parts and aren’t exported.

Next: [Loops and conditions](lang-loop.html)
