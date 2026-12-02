# Fix the hardcover cover position, for good

## The problem
Printed hardcover books (Lulu case wrap) come back with the front cover artwork
shifted toward the spine (left) and the back cover shifted toward the spine
(right). This has been "fixed" three times with hand-tuned constants. Each fix
was a guess. This time the numbers come from Lulu's own template and a test
proves them.

## The evidence (measured, not guessed)
Lulu's cover template for this book, `w48pvz9-cover-template.pdf` (6x9
hardcover case wrap, 66 pages), states:

- Total document size: 355.6 × 273.05mm (14" × 10.75")
- Book trim size (the BOARD, i.e. the visible cover): 158.75 × 241.3mm (6.25" × 9.5")
- Spine width: 6.35mm
- Wrap area (folds under the board), from the sheet edge: 15.875mm (0.625")
- Safety margin, from the wrap edge inward: 15.875mm (0.625")

These are self-consistent:
- Width: 15.875 + 158.75 + 6.35 + 158.75 + 15.875 = 355.6
- Height: 15.875 + 241.3 + 15.875 = 273.05

So for a hardcover case wrap:
- Visible board = page + 6.35mm on the fore-edge, and + 6.35mm at head and tail
  (none on the spine edge)
- Lost edge (wrap) = 15.875mm per outer side
- Safe zone for text = 15.875mm inside every board edge, including the spine edge

`src/utils/generateCoverPDF.ts` currently uses:
- `LOST_EDGE.hardcover = 19.05` → should be **15.875**
- `BOARD_OVERHANG.hardcover = 3.175` → should be **6.35**
- `SAFE_MARGIN = 8` for every binding → hardcover needs **15.875**
  (softcover/dustjacket: leave as they are unless Lulu's softcover template says otherwise)

Measured on the last generated test cover (`cover-hardcover-84p_1.pdf`, same
355.6 × 273.05mm sheet): the front panel content is centred at 257.17mm from
the left edge. Lulu's board centre is 260.35mm. That's 3.18mm toward the spine.
The back panel is 3.17mm off the other way. The spine is correct.

## What to do
1. Read `src/utils/generateCoverPDF.ts` and `scripts/check-cover.mjs` in full
   first. Keep the existing comments' history but correct them.
2. Replace the hardcover numbers above. Derive panel edges from the sheet size
   and spine width Lulu's API returns, plus these per-binding constants. No
   hand-tuned "nudge" values anywhere.
3. Make the safe margin per binding (hardcover 15.875mm). Check every piece of
   text and the cover image on both panels and the spine stays inside it,
   including the footer lines ("tellmeyourstory.uk" etc.). Move or shrink
   anything that doesn't fit rather than letting it cross the line.
4. Update `scripts/check-cover.mjs` to use the same constants, so its guide
   lines match Lulu's template.
5. Add an automated test (`scripts/test-cover-geometry.mjs`, run with
   `npm run test:cover`) that:
   - Generates a hardcover cover for the template's case (66 pages, spine 6.35mm,
     sheet 355.6 × 273.05mm) without calling Lulu.
   - Asserts: front panel centre = 260.35mm ± 0.3mm, back panel centre =
     95.25mm ± 0.3mm, spine centre = 177.8mm ± 0.3mm, vertical centre =
     136.525mm ± 0.3mm.
   - Asserts every text line's bounding box sits inside the safe zone
     (use pdf.js or pdftotext -bbox to read positions from the generated PDF).
   - Repeats for a thick book (e.g. 300 pages, using Lulu's spine width for
     that count) to prove nothing depends on the 66-page numbers.
   - Repeats for softcover so that path is not broken.
6. Render a PNG of the generated hardcover cover with Lulu's template guides
   drawn on top (wrap edge, board edge, safety line, spine) so Mark can see it.
   Save to `scripts/output/cover-check.png`.
7. Run the test, fix until it passes, then show Mark the PNG and the test output.
   Do not commit or deploy until Mark has looked at the PNG.

## Don't
- Don't add offsets to make one book look right. If the test passes and a
  print still looks off, the constants are wrong, not the layout.
- Don't touch the interior PDF (`useTrueBookExport.ts`).
- Don't call Lulu's print API or create print jobs.

## Before ordering a real proof
Ask Mark to order ONE hardcover proof from Lulu of a short test book, and
measure on the printed book: the distance from the cover's left edge to the
title's left edge, and from the right edge to the title's right edge. They
should be equal within about 1mm.
