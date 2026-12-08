@echo off
echo Updating OblivionOS...
git fetch origin
git reset --hard origin/main
npm install
npm run build
echo.
echo Update complete. Run start.bat to start.
pause
