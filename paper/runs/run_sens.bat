@echo off
rem R_OUT sensitivity: the same 5 C with r = 2.5 and r = 3.0 (main library: Hill radius 3.91), each in its own window.
rem Start from the repository folder: paper\runs\run_sens.bat
cd /d "%~dp0\..\.."
start "r 2.5" cmd /k npx --yes tsx paper/r2_edges.ts paper/runs/sens_r2.5.json
start "r 3.0" cmd /k npx --yes tsx paper/r2_edges.ts paper/runs/sens_r3.0.json
