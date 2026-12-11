# Mac/Linux. On Windows use:  powershell -File dev.ps1 <target>
PY=backend/.venv/bin/python
.PHONY: setup dev seed seed-restaurant test openapi
setup:
	python3 -m venv backend/.venv && $(PY) -m pip install -r backend/requirements.txt
	cd frontend && [ -f package.json ] && npm install || true
seed:
	cd backend && .venv/bin/python -m app.seed.seed --preset home_bakery
seed-restaurant:
	cd backend && .venv/bin/python -m app.seed.seed --preset restaurant
dev:
	cd backend && .venv/bin/python -m uvicorn app.main:app --reload --port 8000 & \
	cd frontend && [ -f package.json ] && npm run dev; wait
test:
	cd backend && .venv/bin/python -m pytest -q
openapi:
	cd backend && .venv/bin/python -m app.export_openapi
