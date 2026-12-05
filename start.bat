@echo off
setlocal EnableExtensions
title DriveMate - Launcher
color 0A

:: Ensure script runs from the repository root directory
cd /d "%~dp0"

set "CHECK_ONLY=0"
if /i "%~1"=="--check" set "CHECK_ONLY=1"

echo.
echo  ==============================================================
echo             DriveMate - Vehicle Rental Platform Launcher
echo  ==============================================================
echo.

:: 1. Check Node.js installation
where node >nul 2>&1
if errorlevel 1 (
    color 0C
    echo [ERROR] Node.js is not installed or not found in system PATH.
    echo Please install Node.js v20+ from https://nodejs.org
    echo.
    if "%CHECK_ONLY%"=="0" pause
    exit /b 1
)

:: 2. Check npm installation
where npm >nul 2>&1
if errorlevel 1 (
    color 0C
    echo [ERROR] npm is not installed or not found in system PATH.
    echo.
    if "%CHECK_ONLY%"=="0" pause
    exit /b 1
)

echo [*] Detected Node and npm versions:
call node -v
call npm -v
echo.

:: 3. Verify and install root dependencies (concurrently)
if not exist "node_modules\concurrently\" (
    echo [*] Installing root dependencies...
    call npm install
    if errorlevel 1 (
        color 0C
        echo [ERROR] Failed to install root dependencies.
        if "%CHECK_ONLY%"=="0" pause
        exit /b 1
    )
    echo [+] Root dependencies installed.
    echo.
)

:: 4. Verify and install server dependencies (including security middleware packages)
set "NEED_SERVER_INSTALL=0"
if not exist "server\node_modules\" set "NEED_SERVER_INSTALL=1"
if not exist "server\node_modules\helmet\" set "NEED_SERVER_INSTALL=1"
if not exist "server\node_modules\express-rate-limit\" set "NEED_SERVER_INSTALL=1"
if not exist "server\node_modules\cookie-parser\" set "NEED_SERVER_INSTALL=1"

if "%NEED_SERVER_INSTALL%"=="1" (
    echo [*] Installing or updating server dependencies...
    call npm --prefix server install
    if errorlevel 1 (
        color 0C
        echo [ERROR] Failed to install server dependencies.
        if "%CHECK_ONLY%"=="0" pause
        exit /b 1
    )
    echo [+] Server dependencies installed.
    echo.
)

:: 5. Verify and install client dependencies
if not exist "client\node_modules\@angular\core\" (
    echo [*] Installing or updating client dependencies...
    call npm --prefix client install
    if errorlevel 1 (
        color 0C
        echo [ERROR] Failed to install client dependencies.
        if "%CHECK_ONLY%"=="0" pause
        exit /b 1
    )
    echo [+] Client dependencies installed.
    echo.
)

:: 6. Check server\.env presence and create from template if absent
if not exist "server\.env" (
    if exist "server\.env.example" (
        echo [!] server\.env not found. Creating from server\.env.example...
        copy "server\.env.example" "server\.env" >nul
        color 0E
        echo [ACTION REQUIRED] Created server\.env from server\.env.example.
        echo Please edit server\.env and fill in JWT_SECRET, RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, and MONGODB_URI before starting.
        echo.
        if "%CHECK_ONLY%"=="0" pause
        exit /b 1
    ) else (
        color 0C
        echo [ERROR] Missing both server\.env and server\.env.example.
        echo.
        if "%CHECK_ONLY%"=="0" pause
        exit /b 1
    )
)

:: 7. Validate required server environment variables without exposing secret values
echo [*] Validating server\.env configuration...
node -e "const { validateEnv, getClientUrls, isMockPaymentsEnabled, isDigiLockerSandboxEnabled, isInMemoryFallbackAllowed } = require('./server/src/config/env'); try { validateEnv({ exitOnError: false }); } catch (e) { console.error('[ERROR] ' + e.message); process.exit(1); } const placeholders = []; for (const k of ['JWT_SECRET', 'RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET']) { if (/^your_/i.test((process.env[k] || '').trim())) placeholders.push(k); } if (placeholders.length) { console.error('[ERROR] Replace template placeholder values in server/.env for: ' + placeholders.join(', ')); process.exit(1); } console.log('[+] Env OK | NODE_ENV=' + (process.env.NODE_ENV || 'development') + ' | PORT=' + (process.env.PORT || '5000') + ' | CLIENT_URL=' + getClientUrls().join(',')); console.log('[*] Dev flags | MOCK_PAYMENTS=' + isMockPaymentsEnabled() + ' | DIGILOCKER_SANDBOX=' + isDigiLockerSandboxEnabled() + ' | IN_MEMORY_FALLBACK=' + isInMemoryFallbackAllowed());"
if errorlevel 1 (
    color 0C
    echo.
    echo [ERROR] Server startup blocked due to missing or placeholder credentials in server\.env.
    echo Required keys: JWT_SECRET, RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET
    echo Note: MongoDB is also required unless ALLOW_IN_MEMORY_FALLBACK=true in non-production.
    echo.
    if "%CHECK_ONLY%"=="0" pause
    exit /b 1
)

echo.
echo [+] All dependencies and environment checks passed.
if "%CHECK_ONLY%"=="1" (
    echo [+] Pre-flight check completed cleanly.
    exit /b 0
)

echo.
echo ==============================================================
echo  Starting DriveMate Services...
echo   - Backend API    : http://localhost:5000
echo   - API Health     : http://localhost:5000/api/health
echo   - Frontend App   : http://localhost:4200
echo ==============================================================
echo.

title DriveMate - Running (Server and Client)
call npm run dev

if errorlevel 1 (
    color 0C
    echo.
    echo [ERROR] Application stopped with an error.
)

echo.
pause
