# Holes and hole compensation

## Why printed holes come out small

Plastic shrinks as it cools, and curved lines pull inward. Printed holes are usually 0.1–0.4 mm smaller than designed. Saypart makes holes slightly larger in the model to cancel this out.

## Which value to use

On the Printer tab, each material has a typical compensation value. For a better one, tap a material to calibrate: print the test piece, measure five holes with calipers and enter the numbers. The app works out the value for your printer.

- If your slicer already compensates holes, turn off Compensate holes in the model. Otherwise holes will be too large.
- Existing projects don’t change on their own. You can switch to the new value under Holes on the Parameters tab. That adds a step to the edit history.

## How large should a hole be?

Reference diameters in mm for common screws. Enter the size you want after printing. The app handles compensation.

| Screw | Clearance hole | Screw head | Heat-set insert hole |
|---|---|---|---|
| M2 | 2.4 | 4.0 | 3.2 |
| M2.5 | 2.9 | 5.0 | 3.6 |
| M3 | 3.4 | 6.0 | 4.0 |
| M4 | 4.5 | 8.0 | 5.6 |
| M5 | 5.5 | 10.0 | 6.4 |

Heat-set inserts vary between brands. Follow the datasheet for yours.

## Three ways to fasten

- **Straight through**: use [Hole](op-hole.html) or [Corner holes](op-corners.html) and a nut on the other side. To hide the screw head, use [Counterbore](op-countersink.html).
- **Heat-set insert**: use [Insert boss](op-insert.html) and press a brass insert in with a soldering iron. It survives repeated assembly.
- **Printed thread**: use [Threaded hole](op-threadhole.html). It is only reliable from about 6 mm upward. Start with a fit gap of 0.3 mm.
