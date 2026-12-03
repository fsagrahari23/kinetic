## What and why

<!-- What does this change, and what problem does it solve? Link the issue if there is one. -->

## How it was tested

<!-- Commands you ran, and anything you checked by hand (e.g. on a GPU machine). -->

## Checklist

- [ ] Tests added or updated (`apps/api/tests`, `apps/agent/tests`)
- [ ] If the API changed: ran `npm run api:generate` at the repo root and committed the result
- [ ] If the database schema changed: added an Alembic migration
- [ ] Touches auth, machine keys, session ownership or the agent's local API? Added a test in `apps/api/tests/test_security.py`
- [ ] No secrets, `.env` files or machine credentials committed
