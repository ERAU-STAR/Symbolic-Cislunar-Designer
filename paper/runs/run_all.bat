@echo off
rem Runs the 8 parts at the same time, each in its own window (about 3 h on 16 threads).
rem Start from the repository folder: paper\runs\run_all.bat
cd /d "%~dp0\..\.."
for /L %%i in (1,1,8) do start "part %%i" cmd /k npx --yes tsx paper/r2_edges.ts paper/runs/config_%%i.json
