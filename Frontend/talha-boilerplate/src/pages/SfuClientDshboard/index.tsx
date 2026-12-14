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
  const [clientName, setClientName] = useState<string>('');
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

  // ✅ NEW — refs mirror latest state taake WS handler (jo sirf mount pe register hota hai)
  // hamesha FRESH producers / sendTransport / localStream dekhe (stale closure fix)
  const localStreamRef = useRef<MediaStream | null>(null);
  const producersRef = useRef<any[]>([]);
  const sendTransportRef = useRef<any>(null);
  // ✅ NEW — admin ko batane ke liye ke is waqt kaunsa camera/mic active hai
  const activeDevicesRef = useRef<{ camera?: string; mic?: string }>({});

  useEffect(() => { localStreamRef.current = localStream; }, [localStream]);
  useEffect(() => { producersRef.current = producers; }, [producers]);
  useEffect(() => { sendTransportRef.current = sendTransport; }, [sendTransport]);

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
            const amIProducing = producersList.some((p: any) => p.socketId === myId || producersRef.current.some(localP => localP.id === p.id || localP.id === p.producerId)); // ✅ FIX — ref se
            if (!amIProducing && producersRef.current.length > 0) { wsRef.current.disconnect(); setTimeout(() => wsRef.current?.connect(), 1500); } // ✅ FIX — ref se
          }
        } catch (err) { }
      }, 10000);
    }
    return () => clearInterval(interval);
  }, [isCallActive, wsConnected, producers]);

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
    await wsRef.current.emitPromise('joinRoom', { roomId: targetRoomId, clientName });
  }, [clientName]);

  const leaveCall = useCallback(async (userInitiated: boolean = false) => {
    try {
      if (wsRef.current && wsRef.current.isConnected) for (const p of producersRef.current) await CloseProducer(p.id).catch(() => { }); // ✅ FIX — ref se
      for (const p of producersRef.current) try { if (p.producer) p.producer.close(); } catch (e) { } // ✅ FIX — ref se
      setProducers([]);
      if (sendTransportRef.current) { try { sendTransportRef.current.close(); } catch (e) { } setSendTransport(null); } // ✅ FIX — ref se
      if (localStreamRef.current) { localStreamRef.current.getTracks().forEach((t) => t.stop()); setLocalStream(null); } // ✅ FIX — ref se
      setDevice(null); setIsCallActive(false);
      activeDevicesRef.current = {}; // ✅ NEW — leaveCall par active devices clear

      if (userInitiated) {
        localStorage.removeItem('sfuClientRoom');
        if (wsRef.current) { wsRef.current.disconnect(); setTimeout(() => wsRef.current?.connect(), 500); }
      }
    } catch (error) { }
  }, [producers, sendTransport, localStream, CloseProducer]);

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

      // ✅ NEW — track initial active devices (admin dropdown me pre-selected dikhane ke liye)
      activeDevicesRef.current = {
        camera: videoTrack?.getSettings().deviceId,
        mic: audioTrack?.getSettings().deviceId,
      };

    } catch (err: any) {
      await leaveCall(false);
      if (err.message?.toLowerCase().includes('router for room') || err.message?.toLowerCase().includes('not found')) { localStorage.removeItem('sfuClientRoom'); setRoomId(''); }
    } finally { setIsLoadingCall(false); isAutoConnecting.current = false; }
  }, [getRtpCap, joinRoom, makeTransportSend, ConnectTransport, Producers, leaveCall]);

  useEffect(() => {
    // ✅ Core Hardware Handler
    const handleHardware = async (kind: 'video' | 'audio', enable: boolean, facingMode?: 'user' | 'environment') => {
      if (kind === 'video') {
        desiredCameraRef.current = { enable, facingMode };
        
        // ✅ MUTEX: Serializes camera operations to prevent Android hardware clash
        videoOpChainRef.current = videoOpChainRef.current.then(async () => {
          const desired = desiredCameraRef.current;
          if (!desired || desired.enable !== enable || desired.facingMode !== facingMode) return;

          const producer = producersRef.current.find(p => p.producer && p.producer.kind === 'video')?.producer; // ✅ FIX — ref se

          if (enable) {
            try {
              // ✅ FIX — purana video track PEHLE stop karo, warna camera busy rehta hai aur
              // getUserMedia/replaceTrack fail ho jata hai (yehi cam-switch ka bug tha)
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
              } else if (sendTransportRef.current) { // ✅ FIX — ref se
                const newProducer = await sendTransportRef.current.produce({ track: newTrack, encodings: [{ maxBitrate: 100000 }, { maxBitrate: 300000 }, { maxBitrate: 900000 }] });
                setProducers(prev => [...prev, { id: newProducer.id, kind: 'video', producer: newProducer }]);
              }

              activeDevicesRef.current.camera = newTrack.getSettings().deviceId; // ✅ NEW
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
            activeDevicesRef.current.camera = undefined; // ✅ NEW
            setLocalStream(prev => {
              prev?.getVideoTracks().forEach(t => { t.stop(); prev.removeTrack(t); });
              return prev;
            });
          }
        });
        return videoOpChainRef.current;
      }

      // Audio handling remains simple
      const producer = producersRef.current.find(p => p.producer && p.producer.kind === 'audio')?.producer; // ✅ FIX — ref se
      if (enable) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          const newTrack = stream.getAudioTracks()[0];
          if (newTrack) {
            if (producer) {
              await producer.replaceTrack({ track: newTrack });
              if (producer.paused) { producer.resume(); if (wsRef.current?.isConnected) await wsRef.current.emitPromise('resumeProducer', { producerId: producer.id }).catch(() => {}); }
            } else if (sendTransportRef.current) { // ✅ FIX — ref se
              const p = await sendTransportRef.current.produce({ track: newTrack, encodings: [{ maxBitrate: 64000 }] });
              setProducers(prev => [...prev, { id: p.id, kind: 'audio', producer: p }]);
            }
            activeDevicesRef.current.mic = newTrack.getSettings().deviceId; // ✅ NEW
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
        activeDevicesRef.current.mic = undefined; // ✅ NEW
        setLocalStream(prev => {
          prev?.getAudioTracks().forEach(t => { t.stop(); prev.removeTrack(t); });
          return prev;
        });
      }
    };

    // ✅ Switch to exact device ID (used by admin)
    const switchDevice = async (kind: 'video' | 'audio', deviceId: string) => {
      if (kind === 'video') {
        desiredCameraRef.current = { enable: true };
        videoOpChainRef.current = videoOpChainRef.current.then(async () => {
          try {
            // ✅ FIX — purana video track PEHLE stop karo, warna camera busy hota hai aur
            // exact-device request OverconstrainedError deti hai (cam switch ka asal bug)
            localStreamRef.current?.getVideoTracks().forEach(t => { try { t.stop(); } catch (e) { } });

            const newStream = await navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: deviceId } } });
            const newTrack = newStream.getVideoTracks()[0];
            if (!newTrack) return;
            const producer = producersRef.current.find(p => p.producer && p.producer.kind === 'video')?.producer; // ✅ FIX — ref se

            if (producer) {
              await producer.replaceTrack({ track: newTrack });
              if (producer.paused) {
                producer.resume();
                if (wsRef.current?.isConnected) await wsRef.current.emitPromise('resumeProducer', { producerId: producer.id }).catch(() => {});
              }
            } else if (sendTransportRef.current) { // ✅ FIX — ref se
              const p = await sendTransportRef.current.produce({ track: newTrack, encodings: [{ maxBitrate: 100000 }, { maxBitrate: 300000 }, { maxBitrate: 900000 }] });
              setProducers(prev => [...prev, { id: p.id, kind: 'video', producer: p }]);
            }

            activeDevicesRef.current.camera = newTrack.getSettings().deviceId || deviceId; // ✅ NEW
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
          const producer = producersRef.current.find(p => p.producer && p.producer.kind === 'audio')?.producer; // ✅ FIX — ref se
          if (producer) {
            await producer.replaceTrack({ track: newTrack });
            if (producer.paused) { producer.resume(); if (wsRef.current?.isConnected) await wsRef.current.emitPromise('resumeProducer', { producerId: producer.id }).catch(() => {}); }
          } else if (sendTransportRef.current) { // ✅ FIX — ref se
            const p = await sendTransportRef.current.produce({ track: newTrack, encodings: [{ maxBitrate: 64000 }] });
            setProducers(prev => [...prev, { id: p.id, kind: 'audio', producer: p }]);
          }
          activeDevicesRef.current.mic = newTrack.getSettings().deviceId || deviceId; // ✅ NEW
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
      toggleCamera: (enabled?: boolean) => { const p = producersRef.current.find(x => x.producer?.kind === 'video')?.producer; handleHardware('video', enabled !== undefined ? enabled : !(p ? !p.paused : false)); }, // ✅ FIX — ref se
      toggleMic: (enabled?: boolean) => { const p = producersRef.current.find(x => x.producer?.kind === 'audio')?.producer; handleHardware('audio', enabled !== undefined ? enabled : !(p ? !p.paused : false)); }, // ✅ FIX — ref se
      switchCamera: (id: string) => switchDevice('video', id),
      switchMic: (id: string) => switchDevice('audio', id),
    };
  }, [establishDevice, leaveCall, localStream, producers, sendTransport]);

  const makeWsConn = useCallback(async () => {
    try {
      if (wsRef.current?.connected) return;
      const ws = new WebSocketClient({ url: import.meta.env.VITE_WS_URL || window.location.origin, token: new URLSearchParams(window.location.search).get('token') || '', autoConnect: true, reconnectionAttempts: 9999, reconnectionDelay: 2000 });
      wsRef.current = ws;

      ws.on('connect', () => {
        setWsConnected(true);
        const savedRoom = localStorage.getItem('sfuClientRoom');
        if (savedRoom && !isAutoConnecting.current) { isAutoConnecting.current = true; setRoomId(savedRoom); setTimeout(() => eventHandlers.current.establishDevice(savedRoom), 1500); }
      });
      ws.on('disconnect', () => { setWsConnected(false); isAutoConnecting.current = false; eventHandlers.current.leaveCall(false); });

      ws.on('executeCommand', async (data: any) => {
        const { command, payload } = data;
        switch (command) {
          case 'requestDeviceList': {
            try {
              // ✅ FIX — pehle FORCE permission prompt tha (har baar popup). Ab Permissions API se
              // SILENT check: sirf tab warm-up call jab permission 'prompt' par ho (ya API support na kare)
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
              
              // ✅ NEW — apni CURRENT active devices bhi bhejo, taake admin dropdown me
              // sahi device pre-selected dikhe (tile ↔ fullscreen sync ke liye zaroori)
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
    return () => { if (wsRef.current) { wsRef.current.destroy(); wsRef.current = null; } };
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