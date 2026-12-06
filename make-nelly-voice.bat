@echo off
REM Records Nellys voice clips in the Demo video voice (en-ZA-LukeNeural).
cd /d "%~dp0"
echo Installing / checking edge-tts...
python -m pip install --quiet --upgrade edge-tts
echo.
echo Recording Nelly voice clips into public\voice\nelly ...
python scripts\generate_nelly_voice.py
echo.
pause
