# SUV 27

Eigenständige Untis-inspirierte Oberfläche für die Schulunterrichtsverwaltung. SUV 27 verwendet dieselbe Supabase-Instanz wie das bestehende Projekt **SUV**.

## Aktueller Stand
- Supabase-Anmeldung und Rollenprüfung (administrator / planner)
- Helle, tabellenorientierte Oberfläche mit oberer Register- und Funktionsleiste
- Raumverwaltung mit Neu, Bearbeiten, Löschen, Filter und Detailformular
- Raumfelder: Kürzel, Langname, Raumart, Kapazität, Gebäude, ein Ausweichraum, Gewichtung 1–4, Abteilung, Gänge, externer Name, Dislozierung, Ausstattung
- Mehrfachzuordnung von Fächern über `room_subjects`

## Datenbank
Gemeinsames Supabase-Projekt: `sbsmeukuasmhmedjjqwp`. Keine zweite Datenbank anlegen.

Die Erweiterung der bestehenden Raumtabelle wurde auf der gemeinsamen Datenbank angewendet. SQL-Dokumentation liegt unter `supabase/migrations/20261209180000_extend_room_master_data_for_suv27.sql`.

## Noch offen
- Browser-/End-to-End-Test mit einem berechtigten Benutzer
- Weitere Stammdatenbereiche und Planungsfunktionen
- GitHub-Pages-Veröffentlichung
