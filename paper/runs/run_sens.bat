@echo off
rem R_OUT sensitivity: the same 5 C with r = 2.0 and r = 3.9, each in its own window.
rem Start from the repository folder: paper\runs\run_sens.bat
cd /d "%~dp0\..\.."
start "r 2.0" cmd /k npx --yes tsx paper/r2_edges.ts paper/runs/sens_r2.0.json
start "r 3.9" cmd /k npx --yes tsx paper/r2_edges.ts paper/runs/sens_r3.9.json
