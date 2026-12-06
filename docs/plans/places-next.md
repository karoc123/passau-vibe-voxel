# Places rebuilt by hand: the next three

Ranked against the Dom, from `tools/preview.mjs` renders of a box round each place (2026-12-06), set beside
Commons photos. How it was ranked: how much a player sees the place from the rivers and from the Oberhaus, how far
the render falls short, and whether a hand script like `stpaul.py` can fix it. Boxes are project cells.

## 1. Kloster Niedernburg, Heilig-Kreuz-Kirche (box ~700..785, 2390..2515)

The convent on the Ort, between the Dom and the Dreiflüsseeck. Its two towers stand over the Inn front and are
seen from the Oberhaus. What the data builds:
- the two towers carry lumpy green cones as wide as the towers. The photos show white towers with gabled tops and
  slim, steep green copper pyramids, a ball and a cross on each;
- olive walls where the church and the convent are white with green window frames and corner bands;
- the convent's roofs come out flat dark grey, where they should be red tiles;
- no belfry arches, and no west front with its portal between the towers.

Photos: "Passau, die Klosterkirche zum Heiligen Kreuz.jpg" (Dguendel, CC BY 3.0), "Kloster Niedernburg Passau
01.jpg" (H.Helmlechner, CC BY-SA 4.0), "20230214 Kloster Niedernburg Passau.jpg" (Flocci Nivis, CC BY 4.0).

## 2. St. Salvator, Ilzstadt (box ~370..500, 2460..2600)

The white Gothic church at the Ilz mouth under the Oberhaus rock, beside the Niederhaus: Passau's postcard view
from the Danube. What the data builds:
- a squat grey block with a rounded orange hip lump on top. The photos show a tall, steep gabled roof of red tiles,
  higher than the walls, and a hipped apse;
- grey walls where they should be white lime render;
- no tall pointed Gothic windows, no ridge turret, no buttresses;
- the yellow side wing is there, but it merges into the church.

The box lies inside the Oberhaus box (veste.py). The script must leave the castle's cells alone.
Photos: "Passau St Salvator 1.jpg" (Aconcagua, CC BY-SA 3.0), "Ilzmündung mit Veste Niederhaus und Kirche
St. Salvator.jpg" (Rolf Kranz, CC BY-SA 4.0), "Passau-Ilzstadt, St. Salvator (3).jpg" (Cmcmcm1, CC BY-SA 4.0).

## 3. St. Gertraud, Innstadt (box ~1045..1098, 1990..2050)

The church with the tall spire on the Inn bank, across the river from the Schaiblingsturm. It is the Innstadt's mark
seen from the Altstadt's Innkai. What the data builds:
- the spire is a black pyramid stepped in coarse blocks. The photos show a slim, steep dark spire over a belfry
  stage with louvred arches and clocks;
- the walls are plain grey-white. The photos show white walls framed in rose: pilasters, cornices, and the tower's
  corners, as on St. Paul;
- no round-arched windows, oval windows or west door in the front;
- the nave's roof rises in steps instead of one gabled slope.

Photos: "Passau, die Kirche St. Gertraud.jpg" (Dguendel, CC BY 3.0), "St. Gertraud und Mariahilf.jpg" (Aconcagua,
CC BY-SA 3.0), "Passau, Inn, Schaiblingsturm und Kirche St. Gertraud.jpg" (Dguendel, CC BY 3.0).

## The rest, and why they ranked lower

- Neue/Alte Residenz: large and on the Inn front, but already a windowed block of about the right mass. What is
  wrong is the colour: the pale green front with white stucco, and the yellow Alte Residenz. Its box overlaps the
  Dom's, so it would be part of `dom` work.
- Votivkirche: lumpy stepped roof and a stub where the onion-topped clock tower should be. But it is hemmed in on
  the Neumarkt and not part of the skyline.
- Schaiblingsturm: already reads right: a white round tower with a red cone, on the water. Only the stepped cone
  and the gate arch beside it are missing.
- St. Severin: the salmon walls and the big tiled roof already match the photos closely. It stands off the rivers.
- St. Matthäus: its tower ends flat, without the green Gothic spire. It stands in a lane and is seen only close up.
- Spitalkirche St. Johann: a grey hall with a small stepped spire, hidden behind St. Paul and the Innkai houses.
- Severinstor and Peichterturm: the Peichterturm's round tower and cone already read. The rubble stone is smooth
  grey. Minor, and off the rivers.
