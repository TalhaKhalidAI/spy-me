import json
import time
import threading
import websocket
from config import SERVER_WS_URL, AGENT_ID
from commands import take_screenshot, get_system_stats, kill_process

def on_message(ws, message):
    """Jab Admin panel se koi command aaye, toh yeh function chalta hai"""
    try:
        data = json.loads(message)
        action = data.get("action")
        command_id = data.get("id")

        print(f"📥 Command Received from Admin: {action}")

        response_data = {}

        if action == "get_stats":
            response_data = get_system_stats()
        elif action == "screenshot":
            response_data = {"image": take_screenshot()}
        elif action == "kill_process":
            process_name = data.get("target")
            response_data = {"result": kill_process(process_name)}
        else:
            response_data = {"error": "Unknown command"}

        # Wapas Admin panel ko data bhejo
        reply = {
            "type": "agent_response",
            "agent_id": AGENT_ID,
            "command_id": command_id,
            "data": response_data
        }
        ws.send(json.dumps(reply))

    except Exception as e:
        print(f"Error handling command: {e}")

def on_error(ws, error):
    print(f"❌ WebSocket Error: {error}")

def on_close(ws, close_status_code, close_msg):
    print("🔌 Connection Closed. Reconnecting in 5 seconds...")
    time.sleep(5)
    start_client()

def on_open(ws):
    print(f"✅ Agent {AGENT_ID} connected to Admin panel.")
    # Handshake bhejein ke agent connected hai
    ws.send(json.dumps({
        "type": "register_agent",
        "agent_id": AGENT_ID,
        "os": "windows/linux"
    }))

def send_heartbeat(ws):
    """Har 10 second baad Admin panel ko batana ke agent zinda hai"""
    while True:
        try:
            stats = get_system_stats()
            ws.send(json.dumps({
                "type": "heartbeat",
                "agent_id": AGENT_ID,
                "cpu": stats["cpu"],
                "ram": stats["ram"]
            }))
            time.sleep(10)
        except:
            break

def start_client():
    websocket.enableTrace(False)
    ws = websocket.WebSocketApp(
        SERVER_WS_URL,
        on_open=on_open,
        on_message=on_message,
        on_error=on_error,
        on_close=on_close
    )

    # Heartbeat thread start karein
    threading.Thread(target=send_heartbeat, args=(ws,), daemon=True).start()

    ws.run_forever()

if __name__ == "__main__":
    print(f"🚀 Starting Python Agent: {AGENT_ID}")
    start_client()