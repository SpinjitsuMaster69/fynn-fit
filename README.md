# Fynn Fitnesstracker

Persönliche Trainings-App als Web-App fürs iPhone. Kein Server, kein Konto, keine Abhängigkeiten.

- Trainingsplan und Trainingsdaten liegen **nicht** in diesem Repository. Der Plan wird in der App als Datei geladen, alles bleibt im Speicher des Geräts.
- `logic.js` enthält die Regeln (Wochen, Gewichtsvorschläge, Schmerzstufen), `app.js` die Oberfläche, `figures.js` die gezeichneten Figuren, `guide.js` die Kurzanleitungen, `sw.js` den Offline-Betrieb.
- `calendar.js` legt Änderungen aus `kalender.json` über den Plan. Die Datei ist verschlüsselt (AES-GCM), der Schlüssel steht nur im privaten Plan.
- Tests: `npm test`
- Lokal starten: `npx http-server .`
- Bei neuen Dateien die Liste in `sw.js` ergänzen und die Cache-Nummer erhöhen.
