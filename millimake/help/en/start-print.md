# Export and print

## A last look before exporting

Tap **Export** at the top right. The app checks three things:

- **Is the model closed?** If it isn’t, slicers may make mistakes.
- **Does it fit your printer?** This uses the build volume on the Printer tab.
- **How thin is the thinnest wall?** Anything below two extrusion lines (about 0.8 mm with a 0.4 mm nozzle) gets a warning, because it may print weak.

## Which format

| For | Choose |
|---|---|
| Slicing and printing | 3MF, which stores units, so nothing gets rescaled |
| A slicer that can’t read 3MF | STL |
| Further editing in CAD | STEP |
| Web or AR preview | GLB or USDZ |

## Make parts easier to print

- **Keep the base flat.** Use [Place on bed](op-ground.html). If the part floats, the slicer fills the gap with supports.
- **Chamfer the bottom edge by 0.4–0.8 mm.** Use [Chamfer](op-chamfer.html) with Bottom. It reduces elephant’s foot and makes the part easier to remove.
- **Use wall thicknesses that are multiples of the nozzle.** With a 0.4 mm nozzle, choose 1.2, 1.6 or 2.0 mm.
- **Leave a gap where parts fit together.** About 0.2 mm per side for a push fit, and 0.3–0.4 mm for sliding parts.
- **Keep overhangs under 45 degrees.** A 45-degree slope under a ledge removes the need for supports.
