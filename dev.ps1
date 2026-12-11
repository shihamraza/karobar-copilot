# Windows equivalent of the Makefile:  powershell -File dev.ps1 setup|seed|seed-restaurant|dev|test|openapi
param([string]$target = "dev")
$py = "backend\.venv\Scripts\python.exe"
switch ($target) {
  "setup" {
    python -m venv backend\.venv; & $py -m pip install -r backend\requirements.txt
    if (Test-Path frontend\package.json) { Push-Location frontend; npm install; Pop-Location }
  }
  "seed"            { Push-Location backend; & ..\$py -m app.seed.seed --preset home_bakery; Pop-Location }
  "seed-restaurant" { Push-Location backend; & ..\$py -m app.seed.seed --preset restaurant; Pop-Location }
  "dev" {
    Start-Process -NoNewWindow -FilePath $py -ArgumentList "-m","uvicorn","app.main:app","--reload","--port","8000" -WorkingDirectory backend
    if (Test-Path frontend\package.json) { Push-Location frontend; npm run dev; Pop-Location }
  }
  "test"    { Push-Location backend; & ..\$py -m pytest -q; Pop-Location }
  "openapi" { Push-Location backend; & ..\$py -m app.export_openapi; Pop-Location }
}
