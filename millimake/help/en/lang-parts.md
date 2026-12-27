# Several parts and appearance

## Each name is one part

```sculta A box and its lid
w = 60  # [30..120, step=1] mm: Width
gap = 0.2  # [0..0.6, step=0.05] mm: Fit gap
wall = 2
body = box(w, 40, 20, z0=0) | bevel(vertical, 5, segs=6) | shell(wall, open_top=true)
_lip = box(w - 2 * (wall + gap), 40 - 2 * (wall + gap), 4, z0=0) | bevel(vertical, 3, segs=6)
lid = box(w, 40, wall, z0=0)
  | bevel(vertical, 5, segs=6)
  | add(_lip | move(0, 0, wall - 0.5))
  | move(0, 50, 0)
```

All parts are exported into one file, and you can arrange them separately in your slicer. Parts shouldn’t overlap. The Inspect page warns you if they do.

Remove a part you no longer need with `del("name")`. Assigning to the same name again replaces the part: `part = part | move(10, 0, 0)`.

## Alignment

- `align(x, center, 0)` centers the part along X. The second item can be `min`, `center` or `max`.
- `align_z0(0)` puts the base at height 0.
- `on(base)` places the part on top of another one. `on(base, gap=2)` lifts it 2 mm, and a negative gap sinks it in.

```sculta Place on top
base = box(40, 40, 10, z0=0)
knob = cyl(8, 12, segs=96) | on(base, gap=2)
```

`size_x(part)`, `size_y(part)` and `size_z(part)` give you a part’s size for use in later expressions.

## Text

```sculta An engraved name plate
part = rect2d(70, 24, r=5, segs=8) | extrude2d(0, 3)
part = part | cut(text3d("MAKER", height=12, depth=2, font="cn.ttf") | on(part, gap=-1))
```

Chinese text needs `font="cn.ttf"`, which covers more than 6,700 common characters. `height` is the letter height and `depth` is the thickness.

## Color and material

The three color numbers are red, green and blue, from 0 to 1:

```sculta Add color
part = sphere(15, segs=96) | align_z0(0) | color(0.16, 0.42, 0.85)
cap = box(30, 30, 6, z0=0) | color(0.95, 0.52, 0.13, faces=top) | move(40, 0, 0)
```

`mat("name", color=(r, g, b), metallic=0.9, roughness=0.25)` gives a metallic look. Color and material only affect the display and formats such as GLB. They don’t change the print size.

Next: [Common hardware](lang-hardware.html)
