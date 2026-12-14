import { useState, useEffect, useCallback } from 'react';

export interface DeviceLite {
  deviceId: string;
  label: string;
  kind: 'videoinput' | 'audioinput' | 'audiooutput';
}

const LS_CAM_KEY = 'sfu_preferred_camera';
const LS_MIC_KEY = 'sfu_preferred_mic';

export function useMediaDevices() {
  const [cameras, setCameras] = useState<DeviceLite[]>([]);
  const [mics, setMics] = useState<DeviceLite[]>([]);
  const [permissionGranted, setPermissionGranted] = useState(false);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      if (devices.some(d => d.label)) setPermissionGranted(true);

      const toLite = (d: MediaDeviceInfo): DeviceLite => ({
        deviceId: d.deviceId,
        label: d.label || `${d.kind} (${d.deviceId.slice(0, 6)}…)`,
        kind: d.kind as DeviceLite['kind'],
      });

      setCameras(devices.filter(d => d.kind === 'videoinput').map(toLite));
      setMics(devices.filter(d => d.kind === 'audioinput').map(toLite));
    } catch (err) {
      console.error('❌ enumerateDevices failed:', err);
    }
  }, []);

  // ✅ NEW — Permissions API se CHECK karo (koi prompt nahi), taake already-granted
  // ho to dubara getUserMedia call hi na ho. Sirf jab truly 'prompt' state ho tab
  // requestPermissions() khud call karo (UI me button se).
  const checkPermissionSilently = useCallback(async () => {
    try {
      if (!navigator.permissions?.query) {
        // Permissions API available nahi — sirf enumerate karke dekho labels mile ya nahi
        await refresh();
        return;
      }
      const camStatus = await navigator.permissions.query({ name: 'camera' as PermissionName }).catch(() => null);
      const micStatus = await navigator.permissions.query({ name: 'microphone' as PermissionName }).catch(() => null);

      const granted = camStatus?.state === 'granted' || micStatus?.state === 'granted';
      if (granted) {
        setPermissionGranted(true);
        await refresh();
      } else {
        // 'prompt' ya 'denied' — enumerate karo (labels khali aayenge, permissionGranted false rahega)
        await refresh();
      }

      // ✅ Live update — agar user browser settings se permission badal de, turant react karo
      if (camStatus) camStatus.onchange = () => checkPermissionSilently();
      if (micStatus) micStatus.onchange = () => checkPermissionSilently();
    } catch (err) {
      await refresh();
    }
  }, [refresh]);

  const requestPermissions = useCallback(async () => {
    setLoading(true);
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      s.getTracks().forEach(t => t.stop());
      setPermissionGranted(true);
      await refresh();
    } catch (err) {
      console.error('❌ Media permission denied:', err);
    } finally {
      setLoading(false);
    }
  }, [refresh]);

  useEffect(() => {
    checkPermissionSilently(); // ✅ prompt nahi karega agar already granted
    const handler = () => refresh();
    navigator.mediaDevices.addEventListener('devicechange', handler);
    return () => navigator.mediaDevices.removeEventListener('devicechange', handler);
  }, [checkPermissionSilently, refresh]);

  const getPreferredCamera = useCallback(() => localStorage.getItem(LS_CAM_KEY), []);
  const getPreferredMic = useCallback(() => localStorage.getItem(LS_MIC_KEY), []);
  const setPreferredCamera = useCallback((id: string) => localStorage.setItem(LS_CAM_KEY, id), []);
  const setPreferredMic = useCallback((id: string) => localStorage.setItem(LS_MIC_KEY, id), []);

  return {
    cameras,
    mics,
    permissionGranted,
    loading,
    refresh,
    requestPermissions,
    getPreferredCamera,
    getPreferredMic,
    setPreferredCamera,
    setPreferredMic,
  };
}