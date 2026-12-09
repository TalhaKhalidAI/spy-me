# commands.py (Cross-Platform Version)
import platform
import psutil
import io
import base64
import subprocess

OS_NAME = platform.system() # 'Windows', 'Darwin' (Mac), 'Linux'

def take_screenshot():
    try:
        # Linux/Mac/Windows ke liye safe approach
        if OS_NAME == "Windows":
            import pyautogui
            img = pyautogui.screenshot()
        elif OS_NAME == "Darwin": # Mac
            # Mac ke liye 'screencapture' command use karein
            subprocess.run(["screencapture", "-x", "-t", "jpg", "/tmp/spy_screen.jpg"])
            from PIL import Image
            img = Image.open("/tmp/spy_screen.jpg")
        else: # Linux
            # Linux (X11/Wayland) ke liye 'grim' ya 'gnome-screenshot'
            subprocess.run(["gnome-screenshot", "-f", "/tmp/spy_screen.jpg"])
            from PIL import Image
            img = Image.open("/tmp/spy_screen.jpg")

        buffered = io.BytesIO()
        img.save(buffered, format="JPEG", quality=50)
        return base64.b64encode(buffered.getvalue()).decode('utf-8')
    except Exception as e:
        return f"Error: {e}"

def get_system_stats():
    return {
        "os": OS_NAME,
        "cpu": psutil.cpu_percent(),
        "ram": psutil.virtual_memory().percent,
        "processes": [p.info['name'] for p in psutil.process_iter(['name'])][:20]
    }

def execute_command(command_str):
    """Admin panel se aane wali OS-level commands chalao"""
    try:
        if OS_NAME == "Windows":
            output = subprocess.check_output(command_str, shell=True, text=True)
        else:
            output = subprocess.check_output(command_str, shell=True, text=True)
        return output.strip()
    except Exception as e:
        return f"Error: {e}"