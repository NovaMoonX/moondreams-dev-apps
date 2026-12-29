# What wins when things overlap on Waybi's map

Owner, Dec 25: "we should always evaluate what's, I guess, a priority when it comes to overlapping content." The map draws in this order, bottom to top, and design review checks every map picture against it.

1. **The map:** streets, parks and their names.
2. **Place circles:** the ring and light fill around each place. They only mark the area, so anything else may cover them.
3. **Places with nobody there:** the place's icon in the middle of its circle.
4. **People:** each person's pin at full size. Someone inside a place has that place's icon tucked under their pin, and the place's own icon is hidden so it isn't drawn twice (the owner's pick D, Dec 25). Someone inside two places shows with the smaller one. A pile of people at a place keeps that place's icon tucked under the pile in the same way, so the place never disappears under it.
5. **What's tapped:** the tapped person's pin and the label with the place they're at. Their pin is added to the map last, so it is drawn over everyone. The label goes above the pin, or below it when another person's pin would sit under it above.

**How it's built:** `src/map/drawOrder.ts` (`DRAW_RANK`, `drawOrder`, `labelBelow`) and the map screen, which adds places before people and the tapped person last; `npm run check:waybi-places` checks the order and the label's side. MapLibre draws a pin added later over one added earlier on both platforms, and style layers (the circles) always sit under pins.

**Places only from zoom 14:** farther out, a place's icon would sit over a block or more and crowd out people, so only people show (`PLACES_MIN_ZOOM`).
