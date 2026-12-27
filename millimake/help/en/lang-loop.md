# Loops and conditions

## Generate positions with a loop

```sculta A circle of holes
n = 6  # [3..16, step=1] : Holes
part = cyl(30, 6, segs=128, z0=0)
  | cut(hole(5, 20), at=[(20 * cos(2 * pi * i / n), 20 * sin(2 * pi * i / n), 0) for i in range(n)])
```

`[expression for i in range(n)]` sets `i` to 0, 1, 2 … n-1 in turn. Trigonometry uses radians. Multiply degrees by `pi / 180` to convert.

## Repeat a whole part

For regular patterns, `array` and `radial` are simpler:

```sculta Linear and circular arrays
part = box(6, 6, 12, z0=0)
  | array(4, step=(10, 0, 0))
_post = cyl(3, 12, segs=48, z0=0)
ring = _post | radial(8, r=24) | move(60, 0, 0)
```

## Choose by condition

Add `if` after a loop to skip items. Use `a if condition else b` to pick one of two values:

```sculta Alternating hole sizes
part = box(70, 30, 4, z0=0)
  | cut([cyl(5 if i % 2 == 0 else 3, 20, segs=48, at=((i - 2) * 13, 0, 0)) for i in range(5)])
```

The operators are `+ - * /`, `//` (whole division), `%` (remainder), comparisons, and `and or not`. The functions are `sqrt sin cos tan asin acos atan atan2 abs min max floor ceil`.

## Limits

A loop or an `at` list can have at most 512 items. For more, split them into several statements.

Next: [Your own macros](lang-macro.html)
