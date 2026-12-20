# User manual generator

Rebuilds `DQD-Gaming-Hub-User-Manual.pdf` (project root) with fresh screenshots of the local dev site.

1. Start the dev stack (backend on :8000, frontend on :5173) and run `python manage.py seed_qa` in the backend container.
2. Create `tokens.json` here with QA sign-in tokens: `{"admin": {"access": "...", "refresh": "..."}, "player": {...}}`
   (issue them in the backend container with `hub.views.common.auth_payload` for qa-admin@dqd.test and qa-player@dqd.test).
   Never commit this file.
3. `pip install playwright reportlab pillow` (uses the installed Microsoft Edge, no browser download).
4. `python shoot.py` then `python build.py ../../DQD-Gaming-Hub-User-Manual.pdf`

Text for every section lives in `build.py`. Keep names identical to the on-screen labels.
