@echo off
rem After all 8 windows have finished: merges the parts, writes the tables and puts the library into public\.
cd /d "%~dp0\..\.."
call npx --yes tsx paper/merge.ts paper/out/all/edge_prob_all.json paper/out/part1/edge_prob_all.json paper/out/part2/edge_prob_all.json paper/out/part3/edge_prob_all.json paper/out/part4/edge_prob_all.json paper/out/part5/edge_prob_all.json paper/out/part6/edge_prob_all.json paper/out/part7/edge_prob_all.json paper/out/part8/edge_prob_all.json || exit /b 1
call npx --yes tsx paper/r2_edges.ts paper/runs/config_tables.json
copy /Y paper\out\all\edge_prob_all.json public\edge_prob_all.json
echo Done: public\edge_prob_all.json (tables in paper\out\all)
