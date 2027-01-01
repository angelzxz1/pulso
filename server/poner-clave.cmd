@echo off
chcp 65001 >nul
cd /d "%~dp0"
set WRANGLER_HIDE_BANNER=true
rem Con fnm, Node no esta en el PATH al abrir con doble clic.
where npx >nul 2>nul || for /f "tokens=*" %%z in ('fnm env --shell cmd') do call %%z
echo.
echo  Contrasena para admin.pulsotracker.com
echo  - Escribe la que quieras, de 14 caracteres o mas, y pulsa Enter.
echo  - No se ve al escribirla o salen asteriscos: es normal.
echo  - Guardala en tu gestor de contrasenas.
echo.
call npx wrangler secret put ADMIN_KEY
echo.
pause
