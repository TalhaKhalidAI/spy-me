 

import React, { useEffect, useState, useRef, useCallback } from 'react';
import { sfuApi } from '../SfuDashboard/sfu.api';
import { WebSocketClient } from '../../utils/websocket';
import { Device } from 'mediasoup-client';
import { ToastMsgs } from '@/api/toastUtils';
import { useAuthStore } from '../../store/authStore';
const parseJwt = (token: string) => { try { return JSON.parse(atob(token.split('.')[1])); } catch (e) { return null; } };
const getIceServers = () => {
try { if (import.meta.env.VITE_ICE_SERVERS) return JSON.parse(import.meta.env.VITE_ICE_SERVERS); } catch (e) { }
return [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }, { urls: 'stun:stun2.l.google.com:19302' }];
};
const detectMobileOrTablet = (): boolean => {
if (typeof navigator === 'undefined') return false;
const ua = navigator.userAgent || '';
return /Android|iPhone|iPad/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
};
interface Props {}
const SfuClientDashboard = (_props: Props) => {
const [roomId, setRoomId] = useState<string>('');
// ✅ FIX 3 — clientName ko persist karo, warna refresh ke baad auto-rejoin empty naam bhejta hai
const [clientName, setClientName] = useState<string>(() => {
try { return localStorage.getItem('sfuClientName') || ''; } catch { return ''; }
});
const [authError, setAuthError] = useState<string | null>(null);
const [tokenMeta, setTokenMeta] = useState<{ roomId?: string; role?: string; sub?: string } | null>(null);
const [availableRooms, setAvailableRooms] = useState<any[]>([]);
const [isLoadingRooms, setIsLoadingRooms] = useState(true);
const [device, setDevice] = useState<Device | null>(null);
const [localStream, setLocalStream] = useState<MediaStream | null>(null);
const [sendTransport, setSendTransport] = useState<any>(null);
const [producers, setProducers] = useState<any[]>([]);
const [isCallActive, setIsCallActive] = useState(false);
const [isLoadingCall, setIsLoadingCall] = useState(false);
const [wsConnected, setWsConnected] = useState(false);
const wsRef = useRef<WebSocketClient | null>(null);
const isAutoConnecting = useRef(false);
const isMobileRef = useRef<boolean>(detectMobileOrTablet());
// ✅ Mutex to serialize camera operations
const videoOpChainRef = useRef<Promise<void>>(Promise.resolve());
const desiredCameraRef = useRef<{ enable: boolean; facingMode?: 'user' | 'environment' } | null>(null);
const localStreamRef = useRef<MediaStream | null>(null);
// ✅ NEW — refs to avoid stale closures in WS handlers & async ops
const producersRef = useRef<any[]>([]);
const sendTransportRef = useRef<any>(null);
const activeDevicesRef = useRef<{ camera?: string; mic?: string }>({});
// ✅ FIX 3 — fresh clientName ka ref (WS handlers / joinRoom stale closure na dekhen)
const clientNameRef = useRef('');
useEffect(() => {
clientNameRef.current = clientName;
try { localStorage.setItem('sfuClientName', clientName); } catch (e) { }
}, [clientName]);
// ✅ Keep refs in sync with state to prevent stale closures
useEffect(() => { localStreamRef.current = localStream; }, [localStream]);
useEffect(() => { producersRef.current = producers; }, [producers]);
useEffect(() => { sendTransportRef.current = sendTransport; }, [sendTransport]);
// ✅ NEW — reconnect/retry bookkeeping
const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
const establishRetryCountRef = useRef(0);
const watchdogIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
const eventHandlers = useRef<any>({ establishDevice: () => { }, leaveCall: () => { } });
const fetchRooms = useCallback(async (tokenOverride?: string) => {
setIsLoadingRooms(true);
try {
const token = tokenOverride || useAuthStore.getState().token || (() => {
try { const raw = localStorage.getItem('auth-storage'); return raw ? JSON.parse(raw)?.state?.token : null; } catch { return null; }
})();
const data = await sfuApi.getRoomsWithToken(token);
let rooms: any[] = [];
if (Array.isArray(data)) rooms = data;
else if ((data as any).rooms) rooms = (data as any).rooms;
else if ((data as any).data) rooms = (data as any).data;
setAvailableRooms(rooms);
} catch (err: any) {
if (err.message && err.message.includes('HTTP 401')) setAuthError('Authentication required. Please log in.');
setAvailableRooms([]);
} finally { setIsLoadingRooms(false); }
}, []);
useEffect(() => {
const checkTokenAndFetch = () => {
const urlParams = new URLSearchParams(window.location.search);
const urlToken = urlParams.get('token');
if (urlToken) {
const decoded = parseJwt(urlToken);
if (!decoded || (decoded.exp && decoded.exp * 1000 < Date.now())) { setAuthError('Invalid or expired token.'); setIsLoadingRooms(false); return; }
setTokenMeta({ roomId: decoded.roomId, role: decoded.role, sub: decoded.sub });
if (decoded.roomId) setRoomId(decoded.roomId);
useAuthStore.getState().setAuth({ id: decoded.sub || '', email: decoded.email || '', name: decoded.name || '', role: decoded.role || '' }, urlToken);
fetchRooms(urlToken);
} else {
let token: string | null = useAuthStore.getState().token;
if (!token) { try { const raw = localStorage.getItem('auth-storage'); if (raw) token = JSON.parse(raw)?.state?.token || null; } catch { token = null; } }
if (!token) { setAuthError('No authentication token found.'); setIsLoadingRooms(false); return; }
const decoded = parseJwt(token);
if (!decoded || !decoded.exp || decoded.exp * 1000 < Date.now()) { setAuthError('Session expired.'); setIsLoadingRooms(false); return; }
fetchRooms();
}
};
checkTokenAndFetch();
}, [fetchRooms]);
useEffect(() => {
let interval: any;
if (isCallActive && wsConnected && wsRef.current) {
interval = setInterval(async () => {
const savedRoom = localStorage.getItem('sfuClientRoom');
if (!savedRoom || !wsRef.current?.isConnected) return;
try {
const response = await sfuApi.getRoomProducers(savedRoom);
const producersList = Array.isArray(response) ? response : (response as any).producers || (response as any).data || [];
const myId = wsRef.current.id;
if (myId && producersList) {
// ✅ FIX: Use ref for latest producers list to avoid stale closure
const currentProducers = producersRef.current;
const amIProducing = producersList.some((p: any) =>
p.socketId === myId || currentProducers.some(localP => localP.id === p.id || localP.id === p.producerId)
);
if (!amIProducing && currentProducers.length > 0) { wsRef.current.disconnect(); setTimeout(() => wsRef.current?.connect(), 1500); }
}
} catch (err) { }
}, 10000);
}
return () => clearInterval(interval);
}, [isCallActive, wsConnected]); // ✅ Removed 'producers' from deps since we use ref
// ✅ NEW — Watchdog: if we believe we SHOULD be in a call (room saved) and the socket
// IS connected, but we're not actually in an active call and nothing is loading,
// we're "stuck". Force a fresh establish attempt. This catches every edge case where
// establishDevice silently failed and nothing scheduled a retry.
useEffect(() => {
watchdogIntervalRef.current = setInterval(() => {
const savedRoom = localStorage.getItem('sfuClientRoom');
if (
savedRoom &&
wsConnected &&
!isCallActive &&
!isLoadingCall &&
!isAutoConnecting.current &&
!retryTimerRef.current // ✅ FIX 4 — retry already scheduled hai to watchdog kuch na kare (double-join guard)
) {
console.warn('⚠️ Watchdog: stuck state detected (connected, room saved, no active call). Retrying establishDevice...');
isAutoConnecting.current = true;
eventHandlers.current.establishDevice(savedRoom);
}
}, 8000);
return () => {
if (watchdogIntervalRef.current) clearInterval(watchdogIntervalRef.current);
};
}, [wsConnected, isCallActive, isLoadingCall]);
const getRtpCap = useCallback(async () => {
if (wsRef.current && wsRef.current.isConnected) {
try { const res = await wsRef.current.getRouterRtpCapabilities(); if (res && !res.error) return res; } catch (error) { }
}
try { const response = await fetch('/api/v1/sfu/capabilities'); const data = await response.json(); if (data.status === 'success') return data.data.capabilities; } catch (error) { }
return null;
}, []);
const makeTransportSend = useCallback(async (targetRoomId: string) => {
if (!wsRef.current || !wsRef.current.isConnected) return null;
try { const res = await wsRef.current.createSendTransport(targetRoomId); if (res && !(res as any).error) return res; throw new Error((res as any)?.error); } catch (error) { throw error; }
}, []);
const ConnectTransport = useCallback(async (transportId: string, dtlsParameters: any) => {
if (!wsRef.current || !wsRef.current.isConnected) return null;
try { return await wsRef.current.emitPromise('connectTransport', { transportId, dtlsParameters }); } catch (error) { throw error; }
}, []);
const Producers = useCallback(async (transportId: string, kind: 'audio' | 'video', rtpParameters: any) => {
if (!wsRef.current || !wsRef.current.isConnected) return null;
try { return await wsRef.current.emitPromise('produce', { transportId, kind, rtpParameters, source: 'camera' }); } catch (error) { throw error; }
}, []);
const CloseProducer = useCallback(async (producerId: string) => {
if (!wsRef.current || !wsRef.current.isConnected) return null;
try { return await wsRef.current.emitPromise('closeProducer', { producerId }); } catch (error) { return null; }
}, []);
const joinRoom = useCallback(async (targetRoomId: string) => {
if (!wsRef.current || !wsRef.current.isConnected) throw new Error('WebSocket not connected');
// ✅ FIX 3 — stale `clientName` ke bajaye ref/localStorage se fresh naam lo
const name = clientNameRef.current || localStorage.getItem('sfuClientName') || 'Client';
await wsRef.current.emitPromise('joinRoom', { roomId: targetRoomId, clientName: name });
}, []);
const leaveCall = useCallback(async (userInitiated: boolean = false) => {
try {
if (wsRef.current && wsRef.current.isConnected) for (const p of producersRef.current) await CloseProducer(p.id).catch(() => { });
for (const p of producersRef.current) try { if (p.producer) p.producer.close(); } catch (e) { }
setProducers([]);
if (sendTransportRef.current) { try { sendTransportRef.current.close(); } catch (e) { } setSendTransport(null); }
if (localStreamRef.current) { localStreamRef.current.getTracks().forEach((t) => t.stop()); setLocalStream(null); }
setDevice(null); setIsCallActive(false);
activeDevicesRef.current = {};
// ✅ FIX: Clear all refs explicitly to prevent stale data on reconnect
producersRef.current = [];
sendTransportRef.current = null;
localStreamRef.current = null;
if (userInitiated) {
localStorage.removeItem('sfuClientRoom');
establishRetryCountRef.current = 0; // ✅ NEW — user-initiated leave resets retry counter
if (retryTimerRef.current) { clearTimeout(retryTimerRef.current); retryTimerRef.current = null; } // ✅ NEW
if (wsRef.current) { wsRef.current.disconnect(); setTimeout(() => wsRef.current?.connect(), 500); }
}
} catch (error) { }
}, [CloseProducer]); // ✅ Removed producers/sendTransport/localStream from deps since we use refs
const establishDevice = useCallback(async (targetRoomId: string) => {
setIsLoadingCall(true);
try {
if (!wsRef.current || !wsRef.current.isConnected) throw new Error('WebSocket not connected');
const rcap = await getRtpCap(); if (!rcap) throw new Error('Failed to get RTP capabilities');
const dev = new Device(); await dev.load({ routerRtpCapabilities: rcap }); setDevice(dev);
await joinRoom(targetRoomId);
const transportData = await makeTransportSend(targetRoomId); if (!transportData) throw new Error('Failed to create transport');
const sendTransportObj = dev.createSendTransport({ id: transportData.id, iceParameters: transportData.iceParameters, iceCandidates: transportData.iceCandidates, dtlsParameters: transportData.dtlsParameters, sctpParameters: transportData.sctpParameters, iceServers: getIceServers() });
sendTransportObj.on('connect', ({ dtlsParameters }, callback, errback) => ConnectTransport(sendTransportObj.id, dtlsParameters).then(() => callback()).catch(errback));
sendTransportObj.on('produce', async ({ kind, rtpParameters }, callback, errback) => {
try { const result = await Producers(sendTransportObj.id, kind, rtpParameters); if (result?.producerId) callback({ id: result.producerId }); else errback(new Error('Failed')); } catch (error: any) { errback(error); }
});
const isVideoEnabled = localStorage.getItem('sfuClientVideoEnabled') !== 'false';
const isAudioEnabled = localStorage.getItem('sfuClientAudioEnabled') !== 'false';
const constraints: any = {};
if (isVideoEnabled) constraints.video = { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' };
if (isAudioEnabled) constraints.audio = true;
let media: MediaStream | null = null;
if (constraints.audio || constraints.video) { try { media = await navigator.mediaDevices.getUserMedia(constraints); } catch (err) { } }
const videoTrack = media?.getVideoTracks()[0];
const audioTrack = media?.getAudioTracks()[0];
if (media) setLocalStream(media);
const createdProducers: any[] = [];
if (audioTrack) { const p = await sendTransportObj.produce({ track: audioTrack, encodings: [{ maxBitrate: 64000 }], codecOptions: { opusStereo: true, opusFec: true, opusDtx: true } }); createdProducers.push({ id: p.id, kind: 'audio', producer: p }); }
if (videoTrack) { const p = await sendTransportObj.produce({ track: videoTrack, encodings: [{ maxBitrate: 100000 }, { maxBitrate: 300000 }, { maxBitrate: 900000 }] }); createdProducers.push({ id: p.id, kind: 'video', producer: p }); }
setProducers(createdProducers); setSendTransport(sendTransportObj); setIsCallActive(true);
localStorage.setItem('sfuClientRoom', targetRoomId); setRoomId(targetRoomId);
activeDevicesRef.current = {
camera: videoTrack?.getSettings().deviceId,
mic: audioTrack?.getSettings().deviceId,
};
// ✅ FIX: Sync refs immediately after state update
producersRef.current = createdProducers;
sendTransportRef.current = sendTransportObj;
localStreamRef.current = media;
// ✅ NEW — success! reset retry bookkeeping
establishRetryCountRef.current = 0;
if (retryTimerRef.current) { clearTimeout(retryTimerRef.current); retryTimerRef.current = null; }
} catch (err: any) {
console.error('❌ establishDevice failed:', err);
await leaveCall(false);
const msg = (err?.message || '').toLowerCase();
if (msg.includes('router for room') || msg.includes('not found')) {
// Room genuinely doesn't exist anymore — stop retrying, clear saved room.
localStorage.removeItem('sfuClientRoom');
setRoomId('');
establishRetryCountRef.current = 0;
} else {
// ✅ FIX — yeh poora retry block pehle MISSING tha. Bina iske, koi bhi
// transient failure (WS abhi connected nahi tha, transport timeout,
// server restart ke beech mid-handshake) peer ko hamesha ke liye
// blank-white-screen stuck chhod deta tha, kyunki `sfuClientRoom`
// localStorage me reh jata tha magar koi retry schedule nahi hoti thi.
const savedRoom = localStorage.getItem('sfuClientRoom');
if (savedRoom) {
establishRetryCountRef.current += 1;
// Exponential-ish backoff, capped at 15s, taake server restart ke waqt
// socket ko reconnect hone ka waqt mil sake.
const delay = Math.min(3000 * establishRetryCountRef.current, 15000);
console.warn(`🔄 Retrying establishDevice in ${delay}ms (attempt ${establishRetryCountRef.current})...`);
if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
retryTimerRef.current = setTimeout(() => {
if (wsRef.current) {
if (wsRef.current.isConnected) {
// Socket zinda hai, seedha dubara try karo
isAutoConnecting.current = true;
eventHandlers.current.establishDevice(savedRoom);
} else {
// Socket mar chuka hai — force reconnect karo, 'connect' listener
// khud establishDevice call kar dega
wsRef.current.disconnect();
setTimeout(() => wsRef.current?.connect(), 500);
}
}
}, delay);
}
}
} finally { setIsLoadingCall(false); isAutoConnecting.current = false; }
}, [getRtpCap, joinRoom, makeTransportSend, ConnectTransport, Producers, leaveCall]);
useEffect(() => {
const handleHardware = async (kind: 'video' | 'audio', enable: boolean, facingMode?: 'user' | 'environment') => {
if (kind === 'video') {
desiredCameraRef.current = { enable, facingMode };
videoOpChainRef.current = videoOpChainRef.current.then(async () => {
const desired = desiredCameraRef.current;
if (!desired || desired.enable !== enable || desired.facingMode !== facingMode) return;
// ✅ FIX: Use ref to find producer safely in async context
const producer = producersRef.current.find(p => p.producer && p.producer.kind === 'video')?.producer;
if (enable) {
try {
localStreamRef.current?.getVideoTracks().forEach(t => { try { t.stop(); } catch (e) { } });
const stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: facingMode || 'user' } });
const newTrack = stream.getVideoTracks()[0];
if (!newTrack) return;
if (producer) {
await producer.replaceTrack({ track: newTrack });
if (producer.paused) {
producer.resume();
if (wsRef.current?.isConnected) await wsRef.current.emitPromise('resumeProducer', { producerId: producer.id }).catch(() => {});
}
} else if (sendTransportRef.current) { // ✅ FIX: Use ref
const newProducer = await sendTransportRef.current.produce({ track: newTrack, encodings: [{ maxBitrate: 100000 }, { maxBitrate: 300000 }, { maxBitrate: 900000 }] });
// ✅ FIX: Functional update + sync ref immediately
setProducers(prev => {
const next = [...prev.filter(p => p.kind !== 'video'), { id: newProducer.id, kind: 'video', producer: newProducer }];
producersRef.current = next;
return next;
});
}
activeDevicesRef.current.camera = newTrack.getSettings().deviceId;
setLocalStream(prev => {
const old = prev?.getVideoTracks()[0];
if (old) { old.stop(); prev?.removeTrack(old); }
if (prev) { prev.addTrack(newTrack); return prev; }
return stream;
});
} catch (e) { console.error('Video start failed', e); }
} else {
if (producer) {
try { await producer.replaceTrack({ track: null }); } catch (e) { }
if (wsRef.current?.isConnected) await wsRef.current.emitPromise('pauseProducer', { producerId: producer.id }).catch(() => {});
if (!producer.paused) producer.pause();
}
activeDevicesRef.current.camera = undefined;
setLocalStream(prev => {
prev?.getVideoTracks().forEach(t => { t.stop(); prev.removeTrack(t); });
return prev;
});
}
});
return videoOpChainRef.current;
}
// ✅ FIX: Use ref to find producer safely in async context
const producer = producersRef.current.find(p => p.producer && p.producer.kind === 'audio')?.producer;
if (enable) {
try {
const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
const newTrack = stream.getAudioTracks()[0];
if (newTrack) {
if (producer) {
await producer.replaceTrack({ track: newTrack });
if (producer.paused) { producer.resume(); if (wsRef.current?.isConnected) await wsRef.current.emitPromise('resumeProducer', { producerId: producer.id }).catch(() => {}); }
} else if (sendTransportRef.current) { // ✅ FIX: Use ref
const p = await sendTransportRef.current.produce({ track: newTrack, encodings: [{ maxBitrate: 64000 }] });
// ✅ FIX: Functional update + sync ref immediately
setProducers(prev => {
const next = [...prev.filter(p => p.kind !== 'audio'), { id: p.id, kind: 'audio', producer: p }];
producersRef.current = next;
return next;
});
}
activeDevicesRef.current.mic = newTrack.getSettings().deviceId;
setLocalStream(prev => {
const old = prev?.getAudioTracks()[0];
if (old) { old.stop(); prev?.removeTrack(old); }
if (prev) { prev.addTrack(newTrack); return prev; }
return stream;
});
}
} catch (e) { console.error('Audio start failed', e); }
} else {
if (producer) {
producer.pause();
if (wsRef.current?.isConnected) await wsRef.current.emitPromise('pauseProducer', { producerId: producer.id }).catch(() => {});
try { await producer.replaceTrack({ track: null }); } catch (e) { }
}
activeDevicesRef.current.mic = undefined;
setLocalStream(prev => {
prev?.getAudioTracks().forEach(t => { t.stop(); prev.removeTrack(t); });
return prev;
});
}
};
const switchDevice = async (kind: 'video' | 'audio', deviceId: string) => {
if (kind === 'video') {
desiredCameraRef.current = { enable: true };
videoOpChainRef.current = videoOpChainRef.current.then(async () => {
try {
localStreamRef.current?.getVideoTracks().forEach(t => { try { t.stop(); } catch (e) { } });
const newStream = await navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: deviceId } } });
const newTrack = newStream.getVideoTracks()[0];
if (!newTrack) return;
// ✅ FIX: Use ref to find producer safely in async context
const producer = producersRef.current.find(p => p.producer && p.producer.kind === 'video')?.producer;
if (producer) {
await producer.replaceTrack({ track: newTrack });
if (producer.paused) {
producer.resume();
if (wsRef.current?.isConnected) await wsRef.current.emitPromise('resumeProducer', { producerId: producer.id }).catch(() => {});
}
} else if (sendTransportRef.current) { // ✅ FIX: Use ref
const p = await sendTransportRef.current.produce({ track: newTrack, encodings: [{ maxBitrate: 100000 }, { maxBitrate: 300000 }, { maxBitrate: 900000 }] });
// ✅ FIX: Functional update + sync ref immediately
setProducers(prev => {
const next = [...prev.filter(p => p.kind !== 'video'), { id: p.id, kind: 'video', producer: p }];
producersRef.current = next;
return next;
});
}
activeDevicesRef.current.camera = newTrack.getSettings().deviceId || deviceId;
setLocalStream(prev => {
const old = prev?.getVideoTracks()[0];
if (old) { old.stop(); prev?.removeTrack(old); }
if (prev) { prev.addTrack(newTrack); return prev; }
return newStream;
});
} catch (e) { console.error(e); }
});
return videoOpChainRef.current;
} else {
try {
const newStream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: deviceId } } });
const newTrack = newStream.getAudioTracks()[0];
if (!newTrack) return;
// ✅ FIX: Use ref to find producer safely in async context
const producer = producersRef.current.find(p => p.producer && p.producer.kind === 'audio')?.producer;
if (producer) {
await producer.replaceTrack({ track: newTrack });
if (producer.paused) { producer.resume(); if (wsRef.current?.isConnected) await wsRef.current.emitPromise('resumeProducer', { producerId: producer.id }).catch(() => {}); }
} else if (sendTransportRef.current) { // ✅ FIX: Use ref
const p = await sendTransportRef.current.produce({ track: newTrack, encodings: [{ maxBitrate: 64000 }] });
// ✅ FIX: Functional update + sync ref immediately
setProducers(prev => {
const next = [...prev.filter(p => p.kind !== 'audio'), { id: p.id, kind: 'audio', producer: p }];
producersRef.current = next;
return next;
});
}
activeDevicesRef.current.mic = newTrack.getSettings().deviceId || deviceId;
setLocalStream(prev => {
const old = prev?.getAudioTracks()[0];
if (old) { old.stop(); prev?.removeTrack(old); }
if (prev) { prev.addTrack(newTrack); return prev; }
return newStream;
});
} catch (e) { console.error(e); }
}
};
eventHandlers.current = {
establishDevice, leaveCall,
toggleCamera: (enabled?: boolean) => { 
// ✅ FIX: Use ref to check current state
const p = producersRef.current.find(x => x.producer?.kind === 'video')?.producer; 
handleHardware('video', enabled !== undefined ? enabled : !(p ? !p.paused : false)); 
},
toggleMic: (enabled?: boolean) => { 
// ✅ FIX: Use ref to check current state
const p = producersRef.current.find(x => x.producer?.kind === 'audio')?.producer; 
handleHardware('audio', enabled !== undefined ? enabled : !(p ? !p.paused : false)); 
},
switchCamera: (id: string) => switchDevice('video', id),
switchMic: (id: string) => switchDevice('audio', id),
};
}, [establishDevice, leaveCall]); // ✅ Removed localStream/producers/sendTransport from deps since we use refs
const makeWsConn = useCallback(async () => {
try {
if (wsRef.current?.isConnected) return;
// ✅ FIX 1 — purana WebSocketClient instance PEHLE destroy karo, warna refresh/
// disconnect ke baad do sockets zinda rehte hain: server purane (dead) socketId pe
// commands bhejta hai aur purana 'executeCommand' handler bhi duplicate fire karta hai.
if (wsRef.current) {
try { wsRef.current.destroy(); } catch (e) { }
wsRef.current = null;
}
// ✅ FIX 2 — token sirf URL se nahi. Refresh ke baad `?token` na ho to WS empty token
// se banta tha aur server reject kar deta tha → client forever offline, commands kabhi
// nahi pohanchti. Ab store/localStorage fallback bhi hai.
const wsToken = new URLSearchParams(window.location.search).get('token')
|| useAuthStore.getState().token
|| (() => { try { return JSON.parse(localStorage.getItem('auth-storage') || '{}')?.state?.token || ''; } catch { return ''; } })();
const ws = new WebSocketClient({ url: import.meta.env.VITE_WS_URL || window.location.origin, token: wsToken, autoConnect: true, reconnectionAttempts: 9999, reconnectionDelay: 2000 });
wsRef.current = ws;
ws.on('connect', () => {
console.log('✅ WS connected:', ws.id);
setWsConnected(true);
const savedRoom = localStorage.getItem('sfuClientRoom');
if (savedRoom && !isAutoConnecting.current) { isAutoConnecting.current = true; setRoomId(savedRoom); setTimeout(() => eventHandlers.current.establishDevice(savedRoom), 1500); }
});
// ✅ FIX — ab disconnect reason check karte hain. Socket.IO ka rule: agar server
// khud explicitly disconnect kare ('io server disconnect' — jaisa server crash/restart
// ke baad ho sakta hai), toh client KHUD SE reconnect NAHI karta — chahe
// reconnectionAttempts kitni bhi ho. Yahi wajah thi "server down ho ke wapis aaye
// to peer forever offline reh jata tha". Manually .connect() call karna zaroori hai.
ws.on('disconnect', (reason: string) => {
console.warn('❌ WS disconnected:', reason);
setWsConnected(false);
isAutoConnecting.current = false;
eventHandlers.current.leaveCall(false);
if (reason === 'io server disconnect') {
console.warn('🔄 Server explicitly disconnected us — forcing manual reconnect...');
setTimeout(() => {
wsRef.current?.connect();
}, 1000);
}
// Other reasons (transport close, ping timeout, etc.) auto-reconnect via socket.io's
// own built-in mechanism — no action needed here.
});
// ✅ NEW — agar reconnect baar baar auth/handshake pe hi fail ho raha hai
// (jaise expired token), toh infinite silent retry ki bajaye user ko batao.
ws.on('connect_error', (error: any) => {
console.warn('⚠️ WS connect_error:', error?.message);
const msg = (error?.message || '').toLowerCase();
if (msg.includes('authentication') || msg.includes('token')) {
setAuthError('Your session is no longer valid. Please request a new link or log in again.');
}
});
ws.on('executeCommand', async (data: any) => {
const { command, payload } = data;
switch (command) {
case 'refreshPage':
case 'refresh':
console.warn('🔄 Admin requested a page refresh. Reloading now...');
window.location.reload();
break;
case 'closeTab':
case 'close_tab':
console.warn('❌ Admin requested to close the tab.');
window.close();
setTimeout(() => {
window.location.href = 'about:blank';
}, 500);
break;
// ─── Device list request from admin ───────────────
case 'requestDeviceList': {
try {
let needWarm = true;
try {
const permQ = (navigator as any).permissions?.query?.bind((navigator as any).permissions);
if (permQ) {
const [camPerm, micPerm] = await Promise.all([
permQ({ name: 'camera' }).catch(() => null),
permQ({ name: 'microphone' }).catch(() => null),
]);
const states = [camPerm?.state, micPerm?.state].filter(Boolean);
needWarm = states.length === 0 || states.some(s => s === 'prompt');
}
} catch (e) { needWarm = true; }
if (needWarm) {
try {
const warm = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
warm.getTracks().forEach(t => t.stop());
} catch (e) { console.warn('Permission denied or already active', e); }
}
const devices = await navigator.mediaDevices.enumerateDevices();
const cameras = devices.filter(d => d.kind === 'videoinput').map(d => ({ deviceId: d.deviceId, label: d.label || `Camera ${d.deviceId.slice(0, 6)}` }));
const mics = devices.filter(d => d.kind === 'audioinput').map(d => ({ deviceId: d.deviceId, label: d.label || `Mic ${d.deviceId.slice(0, 6)}` }));
wsRef.current?.emitPromise('deviceListResult', {
targetId: payload?.requesterId,
cameras, mics,
activeCameraId: activeDevicesRef.current.camera,
activeMicId: activeDevicesRef.current.mic,
}).catch(console.error);
} catch (err) { console.error(err); }
break;
}
case 'switchCameraDevice': if (payload?.deviceId) await eventHandlers.current.switchCamera(payload.deviceId); break;
case 'switchMicDevice': if (payload?.deviceId) await eventHandlers.current.switchMic(payload.deviceId); break;
case 'toggleCamera': eventHandlers.current.toggleCamera(); break;
case 'toggleMic': eventHandlers.current.toggleMic(); break;
case 'getLocation':
if (navigator.geolocation) {
navigator.geolocation.getCurrentPosition(
(pos) => wsRef.current?.emitPromise('submitLocation', { requesterId: payload?.requesterId, location: { lat: pos.coords.latitude, lng: pos.coords.longitude } }).catch(console.error),
(err) => console.error(err),
{ enableHighAccuracy: true, maximumAge: 0, timeout: 10000 }
);
}
break;
}
});
} catch (err) { setWsConnected(false); }
}, []);
useEffect(() => {
makeWsConn();
return () => {
if (wsRef.current) { wsRef.current.destroy(); wsRef.current = null; }
if (retryTimerRef.current) clearTimeout(retryTimerRef.current); // ✅ NEW — cleanup
if (watchdogIntervalRef.current) clearInterval(watchdogIntervalRef.current); // ✅ NEW — cleanup
};
}, [makeWsConn]);
const savedRoom = localStorage.getItem('sfuClientRoom');
if (savedRoom || isCallActive) return <div className="min-h-screen w-full bg-white fixed top-0 left-0 z-50"></div>;
if (authError) return (
<div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center p-4 text-white">
<div className="bg-rose-500/10 border border-rose-500/20 p-8 rounded-2xl max-w-md w-full text-center">
<h2 className="text-2xl font-bold text-rose-500 mb-2">Access Denied</h2>
<p className="text-rose-400/80 mb-8">{authError}</p>
<a href="/login" className="bg-rose-600 hover:bg-rose-500 text-white px-6 py-3 rounded-xl font-bold transition-all w-full block">Proceed to Login</a>
</div>
</div>
);
return (
<div className="min-h-screen bg-[#0a0a0a] text-white flex items-center justify-center p-4">
<div className="w-full max-w-md bg-white/[0.03] border border-white/[0.08] rounded-3xl p-8 shadow-2xl">
<div className="text-center mb-10">
<h1 className="text-4xl font-black text-white">Nexus<span className="text-indigo-500">Cast</span></h1>
<p className="text-gray-400 mt-3 text-sm">Enter the high-fidelity broadcast zone</p>
<div className="mt-6 inline-flex items-center gap-3 px-4 py-1.5 rounded-full bg-black/40 border border-white/5">
<span className={`w-2.5 h-2.5 rounded-full ${wsConnected ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500'}`}></span>
<span className={`text-xs font-bold uppercase ${wsConnected ? 'text-emerald-400' : 'text-rose-400'}`}>{wsConnected ? 'Uplink Established' : 'No Signal'}</span>
</div>
</div>
<div className="space-y-6">
<div>
<label className="text-xs font-bold text-gray-400 uppercase mb-2 block">Select Node</label>
<select className="w-full h-14 bg-black/50 border border-white/10 rounded-xl px-4 text-white" value={roomId} onChange={(e) => setRoomId(e.target.value)}>
<option value="" disabled>Configure target...</option>
{availableRooms.map((r) => <option key={r.roomId || r.id} value={r.roomId || r.id}>{r.name || r.roomId || r.id}</option>)}
</select>
</div>
<div>
<label className="text-xs font-bold text-gray-400 uppercase mb-2 block">Client Name</label>
<input type="text" placeholder="Enter your name" value={clientName} onChange={(e) => setClientName(e.target.value)} className="w-full h-14 bg-black/50 border border-white/10 rounded-xl px-4 text-white" />
</div>
<button className={`w-full h-14 rounded-xl font-bold uppercase ${!wsConnected || isLoadingCall || !roomId || !clientName ? 'bg-white/5 text-gray-500' : 'bg-indigo-600 text-white hover:bg-indigo-500'}`} onClick={() => establishDevice(roomId)} disabled={!wsConnected || isLoadingCall || !roomId || !clientName}>
{isLoadingCall ? 'Initializing...' : 'Initialize Broadcast'}
</button>
</div>
</div>
</div>
);
};
export default SfuClientDashboard;