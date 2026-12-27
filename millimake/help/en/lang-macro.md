# Your own macros

When you need the same structure several times, name it with `def` and use it like a built-in shape.

```sculta Feet with screw holes
def foot(d, h, screw=3.4) = cyl(d / 2, h, segs=64, z0=0) | cut(hole(screw, h * 4))
part = foot(12, 8)
b = foot(16, 12, screw=4.5) | move(24, 0, 0)
```

- A `def` is a single expression. Whatever is on the right of the equals sign is the result.
- Parameters can have default values, and you can override them by name.
- A macro can call other macros and use variables defined earlier.

`hole(d, h)` is itself a macro. The app adds it for you, with hole compensation, so you don’t need to define it.

## A post with ribs

```sculta A post with triangular ribs
def gusset(len, h, t) = extrude2d([(0, 0), (len, 0), (0, h)], -t / 2, t / 2) | rot(90, 0, 0)
part = box(50, 50, 4, z0=0)
  | add(cyl(6, 30, segs=64, z0=0))
  | add(gusset(16, 20, 3) | move(4, 0, 3))
  | add(gusset(16, 20, 3) | move(4, 0, 3) | rot(0, 0, 120))
  | add(gusset(16, 20, 3) | move(4, 0, 3) | rot(0, 0, 240))
```

Next: [Several parts and appearance](lang-parts.html)
