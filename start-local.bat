@echo off
setlocal EnableExtensions

rem =============================================================================
rem Roomorah - Single-File Local Stack Launcher (Windows)
rem Starts: Local PostgreSQL (PGlite 5433) -> Migrations/Seed/Verify ->
rem         Fastify API (4000) -> React Web (5173) -> Optional Expo Mobile
rem Usage:
rem   start-local.bat                Start DB + API + Web and open browser
rem   start-local.bat --mobile       Also start Expo Mobile dev server
rem   start-local.bat --no-browser   Start stack without opening browser
rem   start-local.bat --verify-only  Start DB if needed, migrate/verify, exit
rem   start-local.bat --help         Show usage help
rem =============================================================================

cd /d "%~dp0"

set "WITH_MOBILE=0"
set "NO_BROWSER=0"
set "VERIFY_ONLY=0"

:parse_args
if "%~1"=="" goto :args_done
if /i "%~1"=="--mobile" set "WITH_MOBILE=1"
if /i "%~1"=="--no-browser" set "NO_BROWSER=1"
if /i "%~1"=="--verify-only" set "VERIFY_ONLY=1"
if /i "%~1"=="--help" goto :show_help
if /i "%~1"=="-h" goto :show_help
shift
goto :parse_args

:args_done
echo.
echo ========================================================
echo   Roomorah - Local Full-Stack Startup
echo ========================================================

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js is not installed or not on PATH. Install Node.js ^>= 20.11.
  exit /b 1
)

where pnpm >nul 2>nul
if errorlevel 1 (
  echo [ERROR] pnpm is not installed or not on PATH. Run: corepack enable
  exit /b 1
)

if not exist ".env" (
  echo [1/6] Creating .env from .env.example...
  copy /y ".env.example" ".env" >nul
) else (
  echo [1/6] Using existing .env configuration.
)

if not exist "node_modules" (
  echo [2/6] Installing workspace dependencies...
  call pnpm install
  if errorlevel 1 goto :failed
) else (
  echo [2/6] Dependencies present ^(node_modules^).
)

echo [3/6] Building workspace packages and generating Prisma Client...
call pnpm build:packages
if errorlevel 1 goto :failed
call pnpm db:generate
if errorlevel 1 goto :failed

set "DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5433/postgres?schema=public&sslmode=disable&connection_limit=1&pgbouncer=true"
set "DIRECT_URL=%DATABASE_URL%"

echo [4/6] Checking local PostgreSQL ^(127.0.0.1:5433^)...
node -e "const net=require('net');const s=net.connect(5433,'127.0.0.1',()=>{s.end();process.exit(0)});s.on('error',()=>process.exit(1));"
if errorlevel 1 (
  if "%VERIFY_ONLY%"=="1" (
    echo [4/6] Running one-shot local DB migration + schema check without spawning persistent window...
    call pnpm db:backup:verify
    if errorlevel 1 goto :failed
    echo [OK] Database schema, RLS policies, and backup round-trip verified cleanly.
    exit /b 0
  )
  echo [4/6] Starting Roomorah Local PostgreSQL ^(127.0.0.1:5433^)...
  start "Roomorah Local DB (5433)" cmd /k "cd /d ""%~dp0"" && node infrastructure\scripts\local-pg.mjs"
  node -e "const net=require('net');const start=Date.now();(function wait(){const s=net.connect(5433,'127.0.0.1',()=>{s.end();process.exit(0)});s.on('error',()=>{if(Date.now()-start>30000){console.error('Timed out waiting for local DB on 127.0.0.1:5433');process.exit(1);}setTimeout(wait,400);});})();"
  if errorlevel 1 goto :failed
) else (
  echo [4/6] Local PostgreSQL already listening on 127.0.0.1:5433.
)

echo [5/6] Applying SQL migrations, seeding metadata, and verifying schema + RLS...
call pnpm db:migrate:apply
if errorlevel 1 goto :failed
call pnpm db:seed
if errorlevel 1 goto :failed
call pnpm db:verify
if errorlevel 1 goto :failed

if "%VERIFY_ONLY%"=="1" (
  echo [OK] Verify-only mode completed successfully.
  exit /b 0
)

echo [6/6] Launching Fastify API ^(http://localhost:4000^) and React Web ^(http://localhost:5173^)...
start "Roomorah API (4000)" cmd /k "cd /d ""%~dp0"" && pnpm dev:api"

echo Waiting for API readiness at http://127.0.0.1:4000/api/v1/ready ...
node -e "const start=Date.now();(async function poll(){try{const r=await fetch('http://127.0.0.1:4000/api/v1/ready');if(r.ok){process.exit(0);}}catch{}if(Date.now()-start>45000){console.error('Timed out waiting for Roomorah API readiness');process.exit(1);}setTimeout(poll,700);})();"
if errorlevel 1 goto :failed

start "Roomorah Web (5173)" cmd /k "cd /d ""%~dp0"" && pnpm dev:web"

if "%WITH_MOBILE%"=="1" (
  echo Launching Expo Mobile dev server...
  start "Roomorah Mobile (Expo)" cmd /k "cd /d ""%~dp0"" && pnpm dev:mobile"
)

echo Waiting for Web server at http://127.0.0.1:5173 ...
node -e "const start=Date.now();(async function poll(){try{const r=await fetch('http://127.0.0.1:5173');if(r.ok){process.exit(0);}}catch{}if(Date.now()-start>30000){process.exit(0);}setTimeout(poll,500);})();"

if "%NO_BROWSER%"=="0" (
  start "" "http://localhost:5173"
)

echo.
echo ========================================================
echo   Roomorah Local Stack is RUNNING!
echo   - Web App:      http://localhost:5173
echo   - Register PG:  http://localhost:5173/register
echo   - API Health:   http://localhost:4000/api/v1/health
echo   - API Ready:    http://localhost:4000/api/v1/ready
echo   - Swagger Docs: http://localhost:4000/api/v1/docs
echo.
echo   To stop: close the opened Roomorah terminal windows or
echo            press Ctrl+C inside each window.
echo ========================================================
exit /b 0

:show_help
echo Roomorah Single-File Local Launcher
echo.
echo Usage:
echo   start-local.bat                Start Local DB + Fastify API + React Web
echo   start-local.bat --mobile       Also start Expo Mobile Metro bundler
echo   start-local.bat --no-browser   Do not auto-open browser window
echo   start-local.bat --verify-only  Run DB + SQL migration verification only
echo   start-local.bat --help         Print this help message
exit /b 0

:failed
echo.
echo [FAILED] Roomorah local startup encountered an error. Check output above.
exit /b 1
