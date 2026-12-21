@echo off
rem Genera los tiles pintados (WebP, zoom 4-12) en server/tiles.
rem Para probar una zona: gen_tiles.bat --min-zoom 10 --max-zoom 12 --bbox 36.6,-6.6,37.2,-5.9 --out C:\tmp\tiles_prueba
"C:/Users/Usuario/miniconda3/python.exe" "%~dp0gen_tiles.py" %*
