# Frontend (workstream B)

Vite + React + TypeScript + Tailwind + shadcn/ui + TanStack Query + @dnd-kit + a calendar library.
Build against `docs/openapi.json` and the endpoint map in `docs/API.md`. The backend runs on http://localhost:8000 (CORS allows :5173).
Tip: generate TS types with `npx openapi-typescript ../docs/openapi.json -o src/api/schema.ts`.
