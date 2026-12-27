# Language basics

The Code tab shows the complete code of the current model. The Build tab, the sliders and AI chat all edit this same code, so you can mix all of them. Tap **Run** after editing. If it works, a new step is added to the edit history. If it fails, the model stays as it was and you see the line number.

## One statement makes one part

```sculta A box
part = box(40, 30, 10, z0=0)
```

The part’s name is on the left of the equals sign and its shape is on the right. Units are millimeters. `z0=0` puts the base on the bed. Without it, shapes are centered on the origin.

Names may contain letters, digits and underscores, and can’t start with a digit.

## Keep working on it with the pipe

`|` hands the result on its left to the operation on its right. You can put each step on its own line:

```sculta Round, shell and drill
part = box(60, 40, 20, z0=0)
  | bevel(vertical, 6, segs=6)
  | shell(2, open_top=true)
  | cut(hole(5, 20), at=[(-20, 0, 0), (20, 0, 0)])
```

- `bevel(edges, size, segs=count)` makes a chamfer without `segs`, and a rounded edge with `segs` between 4 and 8.
- `cut(other shape)` removes material. `at=[...]` repeats the cut at several positions.
- `hole(diameter, length)` is a drill with hole compensation. Use it instead of `cyl` wherever something must fit. The drill is centered on the origin, so its length must be more than twice the part’s thickness to go all the way through.

## Make a size adjustable

Write a comment in this format after a variable, and a slider appears on the Parameters tab:

```sculta An adjustable box
width = 80  # [30..200, step=1] mm: Width
wall = 2  # [1.2..6, step=0.2] mm: Wall thickness
part = box(width, 50, 30, z0=0) | shell(wall, open_top=true)
```

The brackets hold the minimum, maximum and step, followed by the unit and name. With no unit, leave a space before the colon: `n = 6  # [3..12, step=1] : Count`.

To name a hole in the Holes list without a slider, write `screw = 4.2  # hole: Screw hole`.

## Move and rotate

```sculta Move and rotate
part = cyl(8, 30, segs=96)
  | rot(0, 90, 0)
  | move(0, 0, 8)
```

`rot(x, y, z)` turns around the three axes in degrees. `move(x, y, z)` moves in millimeters. Rotating then moving gives a different result from moving then rotating.

## Comments and expressions

Everything after `#` is a comment. You can write expressions directly inside the parentheses, such as `move(width / 2 - 5, 0, 0)`.

Next: [Sketches and curves](lang-sketch.html)
