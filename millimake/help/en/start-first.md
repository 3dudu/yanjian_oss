# Make your first part

The goal: a box with rounded corners, your name on the front, and a screw hole in each corner. No code and no internet needed.

1. On the Projects tab, tap **+** at the top right and choose **Plain block**. You get a 60 × 40 × 20 mm block, with the Build tab open below it.
2. Tap **Round edges**, set Edges to Vertical, drag Radius until it looks right, then tap **Done**.
3. Tap **Shell**, set Wall thickness to 2 mm, then tap **Done**. The block is now a box with an open top.
4. Tap **Engrave text**, set Face to Front, type a name, then tap **Done**.
5. Tap **Corner holes**, set Face to Bottom, then tap **Done**.
6. Tap **Export** at the top right, choose 3MF, save it, and open it in your slicer.

Each Done adds a step to the edit history. If something goes wrong, tap **Undo** at the top right. Cancel leaves no trace. When you like where a model is, tap **History**, then **Save as version** and give it a name.

## Can I change it later?

Yes. Every size from every step appears on the Parameters tab, and you can drag it at any time. Change the block’s width from 60 to 90 and the rounded corners and walls follow.

There is one exception. Holes and text on the front, back, sides and bottom are placed using the size at that moment. If you resize the part afterwards, they stay where they were. Settle the main sizes first, then add holes and text to those faces. The top face has no such limit.

## With several parts

Pick the part to change at the top of the Build tab. It is outlined in blue. New parts appear beside the existing ones. Use [Move](op-move.html) to position them, then [Join](op-add.html) or [Cut](op-cut.html) to combine them.

## When a step doesn’t work

The panel tells you why in one sentence, and the view keeps the last result that worked. The usual cause is a radius or wall that is too large. Try a smaller value.
