@echo off
cd /d "%~dp0\.."

if not exist "node_modules" (
  echo Installing OblivionOS packages for the first time...
  call npm install
)

if not exist "dist" (
  echo Building OblivionOS web view...
  call npm run build
)

echo.
echo Starting OblivionOS (24/7 auto-restart mode)...
echo Open your browser to: http://localhost:3000
echo You can close your browser tab anytime and OblivionOS will keep working.
echo.
node scripts\watchdog.mjs
