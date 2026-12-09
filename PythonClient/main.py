import socketio
import logging
import asyncio
import threading
import re
import fractions
import numpy as np
import mss
import os
import sys
import pyaudio
from aiortc import RTCPeerConnection, VideoStreamTrack, AudioStreamTrack
from av import VideoFrame, AudioFrame
from config import settings

logging.basicConfig(level=getattr(logging, settings.log_level), format='%(asctime)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

sio = socketio.Client()
pc = None
send_transport_id = None
video_track = None
audio_track = None

# ==========================================
# 1. SCREEN SHARE TRACK (Sirf Screen)
# ==========================================
class ScreenShareTrack(VideoStreamTrack):
    def __init__(self):
        super().__init__()
        self.counter = 0
        self.is_active = True
        self.sct = mss.MSS() if hasattr(mss, 'MSS') else mss.mss()
        self.monitor = self.sct.monitors[1] # Primary Monitor

    async def recv(self):
        self.counter += 1
        if not self.is_active:
            return VideoFrame.from_ndarray(np.zeros((480, 640, 3), dtype=np.uint8), format="bgr24")
        
        try:
            img = self.sct.grab(self.monitor)
            frame = np.array(img)[:, :, :3].copy()
            video_frame = VideoFrame.from_ndarray(frame, format="bgr24")
            video_frame.pts = self.counter
            video_frame.time_base = fractions.Fraction(1, 15) # 15 FPS
            return video_frame
        except Exception as e:
            logger.error(f"Screen capture error: {e}")
            return VideoFrame.from_ndarray(np.zeros((480, 640, 3), dtype=np.uint8), format="bgr24")

# ==========================================
# 2. MIC AUDIO TRACK
# ==========================================
class MicAudioTrack(AudioStreamTrack):
    kind = "audio"
    def __init__(self):
        super().__init__()
        self.audio = pyaudio.PyAudio()
        self.stream = None
        self.is_active = True
        self.time_base = fractions.Fraction(1, 48000)
        self.start_time = None
        try:
            info = self.audio.get_host_api_info_by_index(0)
            numdevices = info.get('deviceCount')
            for i in range(0, numdevices):
                if (self.audio.get_device_info_by_host_api_device_index(0, i).get('maxInputChannels')) > 0:
                    self.stream = self.audio.open(format=pyaudio.paInt16, channels=1, rate=48000, input=True, input_device_index=i, frames_per_buffer=960)
                    break
        except Exception as e:
            logger.warning(f"Mic init failed: {e}")
            self.stream = None

    async def recv(self):
        if not self.is_active or self.stream is None:
            return AudioFrame.from_ndarray(np.zeros((1, 960), dtype=np.int16), format='s16', layout='mono')
        try:
            data = self.stream.read(960, exception_on_overflow=False)
            audio_array = np.frombuffer(data, dtype=np.int16)
            frame = AudioFrame.from_ndarray(audio_array.reshape(1, -1), format='s16', layout='mono')
            frame.sample_rate = 48000
            if self.start_time is None:
                import time
                self.start_time = time.time()
            frame.pts = int((time.time() - self.start_time) * 48000)
            return frame
        except Exception as e:
            logger.error(f"Audio error: {e}")
            return AudioFrame.from_ndarray(np.zeros((1, 960), dtype=np.int16), format='s16', layout='mono')

# ==========================================
# 3. SOCKET.IO EVENTS
# ==========================================
@sio.event
def connect():
    logger.info("✅ Connected to Node.js")
    sio.emit('joinRoom', {'roomId': settings.room_id, 'clientName': 'Python_Spy_Agent'}, callback=on_join)

def on_join(response):
    if 'error' in response:
        logger.error(f"❌ Join failed: {response['error']}")
    else:
        logger.info(f"🏠 Joined Room: {response.get('roomId')}")
        threading.Thread(target=lambda: asyncio.run(setup_webrtc()), daemon=True).start()

# ==========================================
# 4. WEBRTC SETUP
# ==========================================
async def setup_webrtc():
    global pc, video_track, audio_track
    pc = RTCPeerConnection()
    video_track = ScreenShareTrack()
    audio_track = MicAudioTrack()
    pc.addTrack(video_track)
    pc.addTrack(audio_track)
    sio.emit('createSendTransport', {'roomId': settings.room_id}, callback=on_transport_created)

def on_transport_created(response):
    global send_transport_id
    if 'error' in response:
        logger.error(f"❌ Transport failed: {response['error']}")
        return
    send_transport_id = response.get('id')
    logger.info(f"🚀 Transport Created: {send_transport_id}")
    threading.Thread(target=lambda: asyncio.run(connect_transport()), daemon=True).start()

async def connect_transport():
    global pc, send_transport_id
    offer = await pc.createOffer()
    await pc.setLocalDescription(offer)
    sdp = pc.localDescription.sdp
    match = re.search(r'a=fingerprint:(sha-\d+) ([0-9A-Fa-f:]+)', sdp)
    if not match: return
    dtls_params = {"role": "auto", "fingerprints": [{"algorithm": match.group(1), "value": match.group(2)}]}
    sio.emit('connectTransport', {'transportId': send_transport_id, 'dtlsParameters': dtls_params}, callback=on_transport_connected)

def on_transport_connected(response):
    if 'error' in response:
        logger.error(f"❌ Connect failed: {response['error']}")
        return
    logger.info("✅ WebRTC Connected! Producing...")
    threading.Thread(target=lambda: asyncio.run(produce_media()), daemon=True).start()

async def produce_media():
    global send_transport_id
    video_rtp = {"codecs": [{"mimeType": "video/VP8", "payloadType": 96, "clockRate": 90000, "parameters": {}, "rtcpFeedback": [{"type": "nack"}, {"type": "nack", "parameter": "pli"}, {"type": "ccm", "parameter": "fir"}, {"type": "goog-remb"}]}], "headerExtensions": [], "encodings": [{"ssrc": 11111111, "rtx": {"ssrc": 22222222}}]}
    sio.emit('produce', {'transportId': send_transport_id, 'kind': 'video', 'rtpParameters': video_rtp, 'source': 'screen'}, callback=lambda r: logger.info(f"🎥 Video Produced: {r.get('producerId')}") if 'error' not in r else logger.error(r['error']))

    audio_rtp = {"codecs": [{"mimeType": "audio/opus", "payloadType": 111, "clockRate": 48000, "channels": 2, "parameters": {"minptime": 10, "useinbandfec": 1}, "rtcpFeedback": [{"type": "transport-cc"}]}], "headerExtensions": [], "encodings": [{"ssrc": 33333333}]}
    sio.emit('produce', {'transportId': send_transport_id, 'kind': 'audio', 'rtpParameters': audio_rtp, 'source': 'mic'}, callback=lambda r: logger.info(f"🎤 Audio Produced: {r.get('producerId')}") if 'error' not in r else logger.error(r['error']))

# ==========================================
# 5. ADMIN COMMANDS
# ==========================================
@sio.on('executeCommand')
def on_command(data):
    logger.info(f"📥 Command: {data}")
    command = data.get('command')
    payload = data.get('payload', {})
    
    if command == 'toggleCamera' and video_track:
        video_track.is_active = payload.get('enabled', True)
        logger.info(f"📹 Screen {'ON' if video_track.is_active else 'OFF'}")
    elif command == 'toggleMic' and audio_track:
        audio_track.is_active = payload.get('enabled', True)
        logger.info(f"🎤 Mic {'ON' if audio_track.is_active else 'OFF'}")
    elif command == 'refresh':
        os.execl(sys.executable, sys.executable, *sys.argv)
    elif command == 'closeTab':
        sio.disconnect()
        os._exit(0)

if __name__ == "__main__":
    logger.info(f"🚀 Starting Agent: {settings.agent_id}")
    sio.connect(settings.server_url, auth={'token': settings.auth_token}, transports=['websocket'])
    sio.wait()