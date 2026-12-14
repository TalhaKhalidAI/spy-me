// ============================================================
// React Hook: SFU WebSocket with Mediasoup Integration
// ============================================================

import { useState, useRef, useCallback, useEffect } from 'react';
import { Device } from 'mediasoup-client';
import type {
  WebSocketClient,
  WebSocketConfig,
  useWebSocket,
  WSProducer,
  WSProducerClosed,
  WSClientLeft,
  WSTransportConnected,
  WSTransportError,
} from '../utils/websocket';

export interface SFUWebSocketState {
  isConnected: boolean;
  socketId: string;
  device: Device | null;
  sendTransport: any | null;
  recvTransport: any | null;
  producers: WSProducer[];
  consumers: any[];
  isReady: boolean;
  // ✅ NEW
  localStream: MediaStream | null;
  activeCameraId: string | null;
  activeMicId: string | null;
}

export interface SFUWebSocketActions {
  connect: () => void;
  disconnect: () => void;
  initDevice: (routerRtpCapabilities: any) => Promise<Device>;
  createSendTransport: () => Promise<any>;
  createRecvTransport: () => Promise<any>;
  connectTransport: (transportId: string, dtlsParameters: any) => Promise<void>;
  produce: (params: {
    transportId: string;
    kind: 'audio' | 'video';
    rtpParameters: any;
    source?: string;
  }) => Promise<{ producerId: string }>;
  consume: (params: {
    transportId: string;
    producerId: string;
    rtpCapabilities: any;
    roomId?: string;
  }) => Promise<any>;
  pauseProducer: (producerId: string) => Promise<void>;
  resumeProducer: (producerId: string) => Promise<void>;
  pauseConsumer: (consumerId: string) => Promise<void>;
  resumeConsumer: (consumerId: string) => Promise<void>;
  closeProducer: (producerId: string) => Promise<void>;
  closeConsumer: (consumerId: string) => Promise<void>;
  // ✅ NEW — device control
  startLocalMedia: (opts?: { cameraId?: string; micId?: string }) => Promise<MediaStream>;
  switchCamera: (deviceId: string) => Promise<void>;
  switchMic: (deviceId: string) => Promise<void>;
  stopCamera: () => Promise<void>;
  stopMic: () => Promise<void>;
}

export function useSFUWebSocket(
  config: WebSocketConfig
): [SFUWebSocketState, SFUWebSocketActions] {
  // ─── State ──────────────────────────────────────────────────
  const [state, setState] = useState<SFUWebSocketState>({
    isConnected: false,
    socketId: '',
    device: null,
    sendTransport: null,
    recvTransport: null,
    producers: [],
    consumers: [],
    isReady: false,
    // ✅ NEW
    localStream: null,
    activeCameraId: null,
    activeMicId: null,
  });

  const deviceRef = useRef<Device | null>(null);
  const sendTransportRef = useRef<any>(null);
  const recvTransportRef = useRef<any>(null);
  const clientRef = useRef<WebSocketClient | null>(null);
  const producersRef = useRef<WSProducer[]>([]);
  const consumersRef = useRef<any[]>([]);

  // ✅ NEW — local mediasoup-client Producer objects (not server WSProducer records)
  const videoProducerRef = useRef<any>(null); // mediasoup-client Producer
  const audioProducerRef = useRef<any>(null); // mediasoup-client Producer
  const localStreamRef = useRef<MediaStream | null>(null);

  // ─── Update State Helpers ──────────────────────────────────

  const updateState = useCallback((updates: Partial<SFUWebSocketState>) => {
    setState(prev => ({
      ...prev,
      ...updates,
    }));
  }, []);

  // ─── WebSocket Client ──────────────────────────────────────

  useEffect(() => {
    const client = new WebSocketClient({
      ...config,
      autoConnect: true,
    });

    clientRef.current = client;

    const unsubConnect = client.on('connect', () => {
      updateState({
        isConnected: true,
        socketId: client.id,
      });
    });

    const unsubDisconnect = client.on('disconnect', () => {
      updateState({
        isConnected: false,
        socketId: '',
        isReady: false,
      });
    });

    const unsubNewProducer = client.on('newProducer', (data: WSProducer) => {
      producersRef.current = [...producersRef.current, data];
      updateState({ producers: producersRef.current });
    });

    const unsubProducerClosed = client.on(
      'producerClosed',
      (data: WSProducerClosed) => {
        producersRef.current = producersRef.current.filter(
          p => p.producerId !== data.producerId
        );
        updateState({ producers: producersRef.current });
      }
    );

    const unsubClientLeft = client.on('clientLeft', (data: WSClientLeft) => {
      producersRef.current = producersRef.current.filter(
        p => p.socketId !== data.socketId
      );
      updateState({ producers: producersRef.current });
    });

    const unsubTransportConnected = client.on(
      'transportConnected',
      (data: WSTransportConnected) => {
        // console.log(`🔗 Transport connected: ${data.transportId}`);
      }
    );

    const unsubTransportError = client.on(
      'transportError',
      (data: WSTransportError) => {
        console.error(`❌ Transport ${data.transportId} error:`, data.error);
      }
    );

    return () => {
      unsubConnect();
      unsubDisconnect();
      unsubNewProducer();
      unsubProducerClosed();
      unsubClientLeft();
      unsubTransportConnected();
      unsubTransportError();
      client.destroy();
      clientRef.current = null;

      // ✅ NEW — cleanup local media on unmount
      localStreamRef.current?.getTracks().forEach(t => t.stop());
      localStreamRef.current = null;
      videoProducerRef.current = null;
      audioProducerRef.current = null;
    };
  }, [config.url, updateState]);

  // ─── Actions ──────────────────────────────────────────────

  const connect = useCallback(() => {
    if (clientRef.current) clientRef.current.connect();
  }, []);

  const disconnect = useCallback(() => {
    if (clientRef.current) clientRef.current.disconnect();
  }, []);

  const initDevice = useCallback(
    async (routerRtpCapabilities: any): Promise<Device> => {
      const device = new Device();
      await device.load({ routerRtpCapabilities });
      deviceRef.current = device;
      updateState({ device });
      return device;
    },
    [updateState]
  );

  const createSendTransport = useCallback(async () => {
    if (!clientRef.current) throw new Error('WebSocket not connected');
    if (!deviceRef.current) throw new Error('Device not initialized');

    const data = await clientRef.current.createSendTransport();

    const transport = deviceRef.current.createSendTransport({
      id: data.id,
      iceParameters: data.iceParameters,
      iceCandidates: data.iceCandidates,
      dtlsParameters: data.dtlsParameters,
      sctpParameters: data.sctpParameters,
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
        { urls: 'stun:stun2.l.google.com:19302' }
      ]
    });

    transport.on('connect', ({ dtlsParameters }, callback) => {
      clientRef.current?.connectTransport(transport.id, dtlsParameters);
      callback();
    });

    // ✅ UPDATED — source ab kind ke hisaab se bhejo (pehle hardcoded 'camera' tha)
    transport.on('produce', async ({ kind, rtpParameters, appData }, callback) => {
      try {
        const result = await clientRef.current!.produce({
          transportId: transport.id,
          kind,
          rtpParameters,
          source: appData?.source || (kind === 'video' ? 'camera' : 'mic'),
        });
        callback({ id: result.producerId });
      } catch (error) {
        callback(new Error(String(error)));
      }
    });

    sendTransportRef.current = transport;
    updateState({ sendTransport: transport });

    return transport;
  }, [updateState]);

  const createRecvTransport = useCallback(async () => {
    if (!clientRef.current) throw new Error('WebSocket not connected');
    if (!deviceRef.current) throw new Error('Device not initialized');

    const data = await clientRef.current.createRecvTransport();

    const transport = deviceRef.current.createRecvTransport({
      id: data.id,
      iceParameters: data.iceParameters,
      iceCandidates: data.iceCandidates,
      dtlsParameters: data.dtlsParameters,
      sctpParameters: data.sctpParameters,
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
        { urls: 'stun:stun2.l.google.com:19302' }
      ]
    });

    transport.on('connect', ({ dtlsParameters }, callback) => {
      clientRef.current?.connectTransport(transport.id, dtlsParameters);
      callback();
    });

    recvTransportRef.current = transport;
    updateState({ recvTransport: transport });

    return transport;
  }, [updateState]);

  const connectTransport = useCallback(
    async (transportId: string, dtlsParameters: any) => {
      if (!clientRef.current) throw new Error('WebSocket not connected');
      await clientRef.current.connectTransport(transportId, dtlsParameters);
    },
    []
  );

  const produce = useCallback(
    async (params: {
      transportId: string;
      kind: 'audio' | 'video';
      rtpParameters: any;
      source?: string;
    }) => {
      if (!clientRef.current) throw new Error('WebSocket not connected');
      return clientRef.current.produce(params);
    },
    []
  );

  const consume = useCallback(
    async (params: {
      transportId: string;
      producerId: string;
      rtpCapabilities: any;
      roomId?: string;
    }) => {
      if (!clientRef.current) throw new Error('WebSocket not connected');
      const result = await clientRef.current.consume({
        ...params,
        socketId: clientRef.current.id,
      });

      const consumer = { ...result, socketId: params.producerId };
      consumersRef.current = [...consumersRef.current, consumer];
      updateState({ consumers: consumersRef.current });

      return result;
    },
    [updateState]
  );

  const pauseProducer = useCallback(async (producerId: string) => {
    if (!clientRef.current) throw new Error('WebSocket not connected');
    await clientRef.current.pauseProducer(producerId);
  }, []);

  const resumeProducer = useCallback(async (producerId: string) => {
    if (!clientRef.current) throw new Error('WebSocket not connected');
    await clientRef.current.resumeProducer(producerId);
  }, []);

  const pauseConsumer = useCallback(async (consumerId: string) => {
    if (!clientRef.current) throw new Error('WebSocket not connected');
    await clientRef.current.pauseConsumer(consumerId);
  }, []);

  const resumeConsumer = useCallback(async (consumerId: string) => {
    if (!clientRef.current) throw new Error('WebSocket not connected');
    await clientRef.current.resumeConsumer(consumerId);
  }, []);

  const closeProducer = useCallback(
    async (producerId: string) => {
      if (!clientRef.current) throw new Error('WebSocket not connected');
      await clientRef.current.closeProducer(producerId);
      producersRef.current = producersRef.current.filter(p => p.producerId !== producerId);
      updateState({ producers: producersRef.current });
    },
    [updateState]
  );

  const closeConsumer = useCallback(
    async (consumerId: string) => {
      if (!clientRef.current) throw new Error('WebSocket not connected');
      await clientRef.current.closeConsumer(consumerId);
      consumersRef.current = consumersRef.current.filter(c => c.id !== consumerId);
      updateState({ consumers: consumersRef.current });
    },
    [updateState]
  );

  // ══════════════════════════════════════════════════════════
  // ✅ NEW — Local device control (camera / mic)
  // ══════════════════════════════════════════════════════════

  /**
   * Capture local camera+mic (ya jo diya ho) aur mediasoup transport se produce karo.
   * Isko tumhari call-start flow me ek hi baar call karo (jahan pehle getUserMedia karte thay).
   */
  const startLocalMedia = useCallback(
    async (opts?: { cameraId?: string; micId?: string }): Promise<MediaStream> => {
      if (!sendTransportRef.current) {
        throw new Error('Send transport not ready — createSendTransport() pehle call karo');
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: opts?.cameraId ? { deviceId: { exact: opts.cameraId } } : true,
        audio: opts?.micId ? { deviceId: { exact: opts.micId } } : true,
      });

      localStreamRef.current = stream;

      const videoTrack = stream.getVideoTracks()[0];
      const audioTrack = stream.getAudioTracks()[0];

      if (videoTrack) {
        videoProducerRef.current = await sendTransportRef.current.produce({
          track: videoTrack,
          appData: { source: 'camera' },
        });
      }
      if (audioTrack) {
        audioProducerRef.current = await sendTransportRef.current.produce({
          track: audioTrack,
          appData: { source: 'mic' },
        });
      }

      updateState({
        localStream: stream,
        activeCameraId: videoTrack?.getSettings().deviceId || null,
        activeMicId: audioTrack?.getSettings().deviceId || null,
      });

      return stream;
    },
    [updateState]
  );

  /**
   * Camera device badlo. Agar pehle se producer hai to replaceTrack (server ko pata nahi chalta,
   * koi naya signaling round-trip nahi hota). Agar producer nahi tha, naya produce karo.
   */
  const switchCamera = useCallback(
    async (deviceId: string) => {
      const newStream = await navigator.mediaDevices.getUserMedia({
        video: { deviceId: { exact: deviceId } },
      });
      const newTrack = newStream.getVideoTracks()[0];

      if (videoProducerRef.current && !videoProducerRef.current.closed) {
        await videoProducerRef.current.replaceTrack({ track: newTrack });
      } else if (sendTransportRef.current) {
        videoProducerRef.current = await sendTransportRef.current.produce({
          track: newTrack,
          appData: { source: 'camera' },
        });
      }

      // purana camera track release karo (hardware free karne ke liye)
      const oldTrack = localStreamRef.current?.getVideoTracks()[0];
      oldTrack?.stop();

      if (localStreamRef.current) {
        if (oldTrack) localStreamRef.current.removeTrack(oldTrack);
        localStreamRef.current.addTrack(newTrack);
      } else {
        localStreamRef.current = newStream;
      }

      updateState({
        localStream: localStreamRef.current,
        activeCameraId: deviceId,
      });
    },
    [updateState]
  );

  /** Mic device badlo — same pattern jaisa switchCamera. */
  const switchMic = useCallback(
    async (deviceId: string) => {
      const newStream = await navigator.mediaDevices.getUserMedia({
        audio: { deviceId: { exact: deviceId } },
      });
      const newTrack = newStream.getAudioTracks()[0];

      if (audioProducerRef.current && !audioProducerRef.current.closed) {
        await audioProducerRef.current.replaceTrack({ track: newTrack });
      } else if (sendTransportRef.current) {
        audioProducerRef.current = await sendTransportRef.current.produce({
          track: newTrack,
          appData: { source: 'mic' },
        });
      }

      const oldTrack = localStreamRef.current?.getAudioTracks()[0];
      oldTrack?.stop();

      if (localStreamRef.current) {
        if (oldTrack) localStreamRef.current.removeTrack(oldTrack);
        localStreamRef.current.addTrack(newTrack);
      } else {
        localStreamRef.current = newStream;
      }

      updateState({
        localStream: localStreamRef.current,
        activeMicId: deviceId,
      });
    },
    [updateState]
  );

  /** Camera band karo — producer close + track stop (video off). */
  const stopCamera = useCallback(async () => {
    if (videoProducerRef.current && !videoProducerRef.current.closed) {
      videoProducerRef.current.close();
      // Server ko bhi batao taake uska ProducerManager entry clean ho
      if (videoProducerRef.current.id) {
        await closeProducer(videoProducerRef.current.id).catch(() => {});
      }
      videoProducerRef.current = null;
    }
    const track = localStreamRef.current?.getVideoTracks()[0];
    track?.stop();
    if (track && localStreamRef.current) localStreamRef.current.removeTrack(track);
    updateState({ localStream: localStreamRef.current, activeCameraId: null });
  }, [closeProducer, updateState]);

  /** Mic band karo. */
  const stopMic = useCallback(async () => {
    if (audioProducerRef.current && !audioProducerRef.current.closed) {
      audioProducerRef.current.close();
      if (audioProducerRef.current.id) {
        await closeProducer(audioProducerRef.current.id).catch(() => {});
      }
      audioProducerRef.current = null;
    }
    const track = localStreamRef.current?.getAudioTracks()[0];
    track?.stop();
    if (track && localStreamRef.current) localStreamRef.current.removeTrack(track);
    updateState({ localStream: localStreamRef.current, activeMicId: null });
  }, [closeProducer, updateState]);

  const actions: SFUWebSocketActions = {
    connect,
    disconnect,
    initDevice,
    createSendTransport,
    createRecvTransport,
    connectTransport,
    produce,
    consume,
    pauseProducer,
    resumeProducer,
    pauseConsumer,
    resumeConsumer,
    closeProducer,
    closeConsumer,
    // ✅ NEW
    startLocalMedia,
    switchCamera,
    switchMic,
    stopCamera,
    stopMic,
  };

  return [state, actions];
}