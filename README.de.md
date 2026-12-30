# spider

Node-basiertes Animationssystem für Spinnen und Tausendfüßer mit three.js und Rapier: schnell laufen, springen,
über Terrain und Hindernisse krabbeln, an Wänden und Decken gehen, mit Insektenflügeln fliegen, als Ragdoll erschlaffen und wieder aufstehen. Gemacht, um in andere Spiele kopiert zu werden,
so wie `suspension`.

**Stand:** alle geplanten Meilensteine: aus Daten gebaute, live editierbare Spinnen und Tausendfüßer laufen und sprinten
über Gelände, Hindernisse, Wände und Decken, springen aus dem Stand oder mit Anlauf, landen und fallen.
Eine geflügelte Ameise hebt ab, fliegt und landet auf jeder Fläche; eine Libelle gleitet auch und fliegt rückwärts; ein Maikäfer pumpt, klappt seine Deckflügel auf und landet hart.
Unter den Vorlagen sind Tiere und eine mechanische Metallspinne.
Alle können sich ducken und in Third oder First Person gespielt werden.

## Starten
```bash
npm install
```
```bash
npm run dev
```
Port: siehe `vite.config.ts`. Die Steuerung steht in der Demo, auch die Debug-Ansicht der Wahrnehmung.

Die Demo hat eingebaute Messungen und einen Benchmark: siehe [src/docs/PERFORMANCE.md](src/docs/PERFORMANCE.md) (Englisch).
`src/measure/vendor/` ist eine erzeugte Kopie, die hier nie bearbeitet wird; `npm run sync:measure` erneuert sie.

## Idee
Ein Tier ist reine Datenbeschreibung: eine Kette von Rumpf-Nodes, daran die Beine, jedes Bein eine Kette von
Segmenten mit Gelenkbereichen. Das System setzt die Füße auf die vorhandene Oberfläche und leitet daraus die Lage des
Rumpfs ab. Die Bewegung ist Animation mit Kollisionsabfragen, keine motorgetriebenen Gelenke. Die Geschwindigkeit
hängt damit nicht an simulierten Motoren.

## Wirbeltiere
Im selben Baukasten liegen Tiere mit eigenem Skelett ([Plan](src/docs/SKELETON_ANIMALS.md)): ein Tiger, der geht, läuft, springt und
klettert, ein Gecko, der geht und klettert, ein Schimpanse im Knöchelgang und ein Humanoid, der geht, läuft, springt und
klettert. Sie lassen sich mit Reglern posieren, erschlaffen und stehen wieder auf. Die Demo bietet sie im selben
Dropdown an wie die anderen Tiere.

## Pflanzen
Unter [src/plants/](src/plants/PLAN.md) liegt ein eigenes, nodebasiertes Pflanzensystem, das nur three.js braucht. Seine
Demo ist die Seite `plants.html`.

## Dokumentation (Englisch)
Einstieg ist der Index [src/docs/README.md](src/docs/README.md). Der Plan für das eine Bewegungssystem für alle Tiere
steht in [src/docs/UNIFICATION.md](src/docs/UNIFICATION.md).
