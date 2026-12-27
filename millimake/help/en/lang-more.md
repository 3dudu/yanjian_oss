# Advanced features

## Deform

```sculta A twisted column
part = box(16, 16, 60, z0=0) | deform("twist", axis=z, angle=90, subdivs=24)
```

| Code | Effect |
|---|---|
| `deform("bend", axis=x, angle=90)` | Bends a part that runs along X; `axis` is the part’s long direction |
| `deform("twist", axis=z, angle=90)` | Twists around the axis |
| `deform("taper", axis=z, factor=-0.5)` | Shrinks the top by half; a positive number enlarges it |
| `deform("shear", axis=z, angle=15, dir=x)` | Leans to one side |
| `deform("curve", path=curve, axis=x)` | Bends along a curve |
| `deform("noise", amount=0.5, scale=0.1)` | Roughens the surface; refine the mesh with `subsurf` first |

`deform("lattice", corners=[eight points])` deforms a part by moving the eight corners of its bounding box. The order is X first, then Y, then Z:

```sculta Lattice deformation
part = box(20, 20, 20) | subsurf(levels=2, crease=true)
  | deform("lattice", corners=[(-10,-10,-10), (10,-10,-10), (-10,10,-10), (10,10,-10), (-4,-10,10), (16,-10,10), (-4,10,10), (16,10,10)])
```

## Smooth transitions

`smooth_add(other part, blend size)` smooths the seam. `smooth_cut` and `smooth_intersect` work the same way. The result is rebuilt from small cells. A smaller `voxel_size` is finer but slower:

```sculta A smooth join
part = box(30, 30, 16, z0=0) | smooth_add(cyl(8, 36, segs=96, z0=0), 5, voxel_size=0.8)
```

## NURBS curves

```sculta A smooth vine
_path = nurbs([(0, 0, 0), (20, 10, 10), (40, -10, 20), (60, 0, 5)], degree=3, segs=48)
part = tube(_path, r=3)
```

## Assertions: let the code check itself

If the condition after `assert` is false, the script stops with an error. It’s a good way to guarantee enough space between parts:

```sculta Check a gap
a = box(20, 20, 10, z0=0)
b = box(20, 20, 10, z0=0) | move(20.4, 0, 0)
assert clearance(a, b) >= 0.3, "parts are too close"
```

## Work with imported models

- `load("file name")` reads a file imported with the project. Add `union=true` if its shells overlap.
- `repair()` fixes small holes, `remesh(voxel_size=0.8)` rebuilds the whole surface, and `decimate(ratio=0.5)` halves the triangles.
- `bisect(normal=(0, 0, 1), offset=10)` cuts at height 10 and keeps the lower half.

## Features that only affect display

`smooth(angle)` and `flat()` control shading. `unwrap()` creates UVs, `tangents()` creates tangents, and `vcolor()` colors by height. They are written to GLB files for rendering software and don’t matter for printing.

Every statement is listed in the [quick reference](reference.html).
