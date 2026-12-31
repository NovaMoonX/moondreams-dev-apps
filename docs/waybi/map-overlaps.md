# People and places on Waybi's map: nothing hidden, nothing jumps

Two owner rules (Dec 31) come before the drawing order below. Design review checks every map picture and flow against both.

## Nothing hides behind something else

"We should always account for stacking of things on our map, what your user cares about. So those being people, pictures, or places. So that's always natural, and we're never trying to hide information."

- **People at one spot sit side by side in one white shape**, each picture whole. No picture covers part of another. One shape draws 20 people at most (a circle can hold 50); past that it says how many there are, and a tap lists everyone.
- **A place keeps its icon.** One that would sit under a person or another place moves just clear of it; its circle stays where the place is.
- **Opening someone's page keeps everyone else at that spot in view.**
- **When there isn't room, make things smaller before leaving anything out.** Anything a picture this size can't show is one tap away in the list, and the shape says how many.

## Nothing jumps

"Nothing should snap between places. It's always smooth."

- A pin glides from its old spot to its new one, and people glide apart and back together: on a tap, a zoom, or when someone leaves or arrives.
- Each picture is the same one all the way: it never disappears in one spot and shows up in another.
- With the phone's reduce motion setting on, things fade in place instead.

## Show what helps, not a dot

"When users are in motion, we should always consider if we can offer something that's more helpful than just a dot." (Owner, Dec 31)

- Ask it of every mark on the map: what does the person looking want to know here? For people on the move, that's how they travel and how fast.
- **People who are together stay together once opened,** in one place, with how they travel and how fast in one place too. Never spread around a middle point: "I need to look at 4 different corners" (Owner, Dec 31). When Waybi isn't sure how they travel, the speed shows alone. The layout is being picked on [#2102](https://github.com/NovaMoonX/moondreams-dev-apps/issues/2102).
- **A place is a way in.** A tap on its icon or its name opens that place's page, and Back brings the map back as it was. When people are gathered there, the first tap opens the group.

Where the app doesn't do this yet is on [#2102](https://github.com/NovaMoonX/moondreams-dev-apps/issues/2102).

## What wins when things overlap

Owner, Dec 25: "we should always evaluate what's, I guess, a priority when it comes to overlapping content." The map draws in this order, bottom to top, and design review checks every map picture against it.

1. **The map:** streets, parks and their names.
2. **Place circles:** the ring and light fill around each place. They only mark the area, so anything else may cover them.
3. **Places with nobody there:** the place's icon in the middle of its circle, or just clear of any person, group or other icon in its way.
4. **People:** each person's pin at full size. Someone inside a place has that place's icon tucked under their pin, and the place's own icon is hidden so it isn't drawn twice (the owner's pick D, Dec 25). Someone inside two places shows with the smaller one. A group keeps the icon of every place its people are in, side by side under its shape, so no place disappears under it. Once opened, the place takes the middle with its name. How fast someone moves sits in a small white mark beside that icon, under the picture (Dec 31); it goes above the picture when another person's pin is right below, so it never covers anyone.
5. **What's tapped:** the tapped person's pin and the label with the place they're at. Their pin is added to the map last, so it is drawn over everyone. The label goes above the pin, or below it when another person's pin would sit under it above.

**How it's built:** people are grouped by the size of the shape they'd make, so no shape covers anyone (`src/map/groupShape.ts`, `pilesAt` in `src/map/pinPiles.ts`), and icons find the nearest clear spot (`src/places/placeOverlap.ts`). `npm run pin-piles:check` tries 1 to 50 people at every zoom, and `npm run check:waybi-place-overlap` tries places on one block. The order is `src/map/drawOrder.ts` (`DRAW_RANK`, `drawOrder`, `labelBelow`) and the map screen, which adds places before people and the tapped person last; `npm run check:waybi-places` checks the order and the label's side. MapLibre draws a pin added later over one added earlier on both platforms, and style layers (the circles) always sit under pins.

**Places only from zoom 14:** farther out, a place's icon would sit over a block or more and crowd out people, so only people show (`PLACES_MIN_ZOOM`).
