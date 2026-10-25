@echo off
setlocal
title DriveMate - Launcher
color 0A

:: Ensure script runs from the repository root directory
cd /d "%~dp0"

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
    echo Please install Node.js from https://nodejs.org
    echo.
    pause
    exit /b 1
)

:: 2. Check npm installation
where npm >nul 2>&1
if errorlevel 1 (
    color 0C
    echo [ERROR] npm is not installed or not found in system PATH.
    echo.
    pause
    exit /b 1
)

echo [*] Detected environment:
call node -v
call npm -v
echo.

:: 3. Check and setup server environment file
if not exist "server\.env" (
    if exist "server\.env.example" (
        echo [!] server\.env not found. Creating from .env.example...
        copy "server\.env.example" "server\.env" >nul
        echo [+] Created server\.env - please configure credentials if needed.
        echo.
    ) else (
        echo [!] Warning: server\.env not found. Make sure environment variables are configured.
        echo.
    )
)

:: 4. Verify and install root dependencies (e.g. concurrently)
if not exist "node_modules\" (
    echo [*] Installing root dependencies...
    call npm install
    if errorlevel 1 (
        color 0C
        echo [ERROR] Failed to install root dependencies.
        pause
        exit /b 1
    )
    echo [+] Root dependencies installed.
    echo.
)

:: 5. Verify and install server dependencies
if not exist "server\node_modules\" (
    echo [*] Installing server dependencies...
    call npm --prefix server install
    if errorlevel 1 (
        color 0C
        echo [ERROR] Failed to install server dependencies.
        pause
        exit /b 1
    )
    echo [+] Server dependencies installed.
    echo.
)

:: 6. Verify and install client dependencies
if not exist "client\node_modules\" (
    echo [*] Installing client dependencies...
    call npm --prefix client install
    if errorlevel 1 (
        color 0C
        echo [ERROR] Failed to install client dependencies.
        pause
        exit /b 1
    )
    echo [+] Client dependencies installed.
    echo.
)

echo [+] All dependencies and configurations verified.
echo.
echo ==============================================================
echo  Starting DriveMate Services...
echo   - Backend Server : http://localhost:5000
echo   - Frontend Client: http://localhost:4200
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
