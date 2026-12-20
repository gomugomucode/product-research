# Yarsha Byte analytics

Download index.html and open it in a modern browser. No installation or server required.

1. Choose Start empty to clear demo events.
2. Record Visit, Sign up, and Purchase for visitor A, then Visit for visitor B.
3. Select those steps in order. Expect 2 visitors, 4 events, and 50% conversion.
4. Export JSON before closing. Import replaces the session. Refresh restores the demo.

The range includes today and the preceding 6 or 29 UTC days. Each visitor counts once per step in chronological order, with input order breaking ties. Conversion divides final-step visitors by first-step visitors. Search filters only the event table. Export includes the entire session.

Import a JSON array like the following using recent Unix milliseconds so events appear within the selected range.

```json
[{"user":"v1","event":"Visit","time":1760000000000}]
```

Use pseudonymous visitor IDs. User and event strings accept 1–100 characters. Import limits are 15 MB and 100,000 rows. Extra fields are discarded. Keep exports out of this public repo.

This browser prototype has no hosted ingestion, database, accounts or replay.
