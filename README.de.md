# spider

Node-basiertes Animationssystem für Spinnen und Tausendfüßer mit three.js und Rapier: schnell laufen, springen,
über Terrain und Hindernisse krabbeln, an Wänden und Decken gehen. Gemacht, um in andere Spiele kopiert zu werden,
so wie `suspension`.

**Stand:** Meilenstein 7 (alle geplanten): aus Daten gebaute, live editierbare Spinnen und Tausendfüßer laufen über Gelände,
Hindernisse, Wände und Decken, springen und fallen.

## Starten
```bash
npm install
```
```bash
npm run dev
```
Port: siehe `vite.config.ts`.

## Idee
Ein Tier ist reine Datenbeschreibung: eine Kette von Rumpf-Nodes, daran die Beine, jedes Bein eine Kette von
Segmenten mit Gelenkbereichen. Das System setzt die Füße auf die vorhandene Oberfläche und leitet daraus die Lage des
Rumpfs ab. Die Bewegung ist Animation mit Kollisionsabfragen, keine motorgetriebenen Gelenke. Die Geschwindigkeit
hängt damit nicht an simulierten Motoren.

## Dokumentation (Englisch)
Siehe die Übersicht in [README.md](README.md).
