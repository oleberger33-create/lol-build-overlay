# LoL Build Overlay

<img src="assets/logo-512.png" width="96" align="right">

Overlay für League of Legends: Builds, Runen, Skill-Reihenfolge und Combos für alle Champions, in der Champ-Auswahl (mit Runen- und Zauber-Import in den Client) und im Spiel als kleines HUD.

**Download:** neueste `LoL-Build-Overlay-Setup-x.y.z.exe` unter [Releases](../../releases/latest).

## Updates
- Die App fragt beim Start und alle 6 Stunden `releases/latest` ab. Gibt es eine neuere Version, erscheint „Jetzt aktualisieren“ (lädt den Installer und installiert still mit `/S`).
- Die Build-Daten (`builds.json` hier im Repo, Feld `dataVersion`) lädt die App separat. Ein neuer Patch braucht also nur ein Update dieser Datei, keinen neuen Installer.

## Quellen
- Builds, Runen, Zauber, Skills, Items: op.gg (Ranked Solo/Duo, Emerald+)
- Combos: mobalytics.gg
- Namen und Icons: Riot Data Dragon

Die App nutzt nur offizielle lokale Riot-Schnittstellen (Live Client Data API, LCU für Runen-Import) und greift nicht ins Spiel ein.
