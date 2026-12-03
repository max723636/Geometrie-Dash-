# Prism Rush 3D

Ein 3D-Rhythmus-Runner für das Handy (Ein-Finger-Steuerung). Vier Fahrzeuge (Würfel, Schiff, Ball, Wave), Sprungpads, Orbs,
Portale, Übungsmodus mit Checkpoints, 5 Level mit eigener Musik. Alle Level wurden automatisch auf Schaffbarkeit geprüft.

## APK bauen

### Variante A – GitHub (ohne PC-Installation)
1. Diesen Ordner als neues GitHub-Repository hochladen (Ordner `.github` und `android` müssen im Repo-Root liegen).
2. Im Repo: **Actions → Build APK → Run workflow** (läuft auch automatisch bei jedem Push).
3. Nach ca. 3–5 Minuten unter **Artifacts → PrismRush3D-APK** die APK herunterladen und auf dem Handy installieren
   („Unbekannte Quellen“ erlauben).

### Variante B – Android Studio
1. Android Studio öffnen → **Open** → Ordner `android/` wählen.
2. **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
3. Die Datei liegt danach unter `android/app/build/outputs/apk/`.

### Variante C – Kommandozeile (JDK 17 + Android SDK vorhanden)
```
cd android
./gradlew assembleRelease
```

## Spiel ändern
Der Quelltext liegt in `src/`. Nach Änderungen:
```
node tools/gen_levels.js     # Level neu erzeugen und prüfen (optional)
node tools/build.js          # erzeugt dist/index.html
cp dist/index.html android/app/src/main/assets/index.html
```

## Steuerung
* Tippen / Halten: Springen (Würfel), Steigen (Schiff, Wave), Schwerkraft umdrehen (Ball)
* Gelbes Pad: automatischer Hochsprung · Gelber Orb: in der Luft tippen für Zusatzsprung
* Am PC: Leertaste / Pfeil hoch / Maus, `P` oder `Esc` = Pause, `R` = Neustart
