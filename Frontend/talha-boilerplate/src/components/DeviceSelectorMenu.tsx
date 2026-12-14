import { Select, MenuItem, FormControl, InputLabel, Stack, CircularProgress, Button, Typography } from '@mui/material';
import { Videocam, Mic } from '@mui/icons-material';
import { useEffect } from 'react';
import { useMediaDevices } from '../hooks/useMediaDevices';

export interface DeviceOption {
  deviceId: string;
  label: string;
}

interface DeviceSelectorMenuProps {
  selectedCameraId?: string | null;
  selectedMicId?: string | null;
  onCameraChange: (deviceId: string) => void;
  onMicChange: (deviceId: string) => void;
  dense?: boolean;
  /** When provided, these REPLACE the local enumerateDevices() list — used for a remote peer's devices. */
  cameraOptions?: DeviceOption[];
  micOptions?: DeviceOption[];
  /** True while waiting on a remote peer to respond with its device list. */
  loadingRemote?: boolean;
}

export function DeviceSelectorMenu({
  selectedCameraId,
  selectedMicId,
  onCameraChange,
  onMicChange,
  dense = false,
  cameraOptions,
  micOptions,
  loadingRemote = false,
}: DeviceSelectorMenuProps) {
  // ✅ Remote mode: an explicit (even empty) array was passed in — never fall back to local enumeration.
  const isRemoteMode = cameraOptions !== undefined || micOptions !== undefined;

  const { cameras: localCameras, mics: localMics, permissionGranted, loading, requestPermissions } = useMediaDevices();

useEffect(() => {
  if (!isRemoteMode && !permissionGranted) requestPermissions();
}, [isRemoteMode, permissionGranted, requestPermissions]);
  const cameras = isRemoteMode ? (cameraOptions ?? []) : localCameras;
  const mics = isRemoteMode ? (micOptions ?? []) : localMics;

  // Local-only: block on permission before showing the dropdowns.
  if (!isRemoteMode && !permissionGranted) {
    return (
      <Stack direction="row" spacing={2} alignItems="center">
        <Typography variant="body2" color="text.secondary">
          Camera/Mic ki list dekhne ke liye permission chahiye
        </Typography>
        <Button size="small" variant="outlined" onClick={requestPermissions} disabled={loading}>
          {loading ? <CircularProgress size={18} /> : 'Allow Access'}
        </Button>
      </Stack>
    );
  }

  // Remote-only: still waiting for the peer to reply with its enumerateDevices() result.
  if (isRemoteMode && loadingRemote && cameras.length === 0 && mics.length === 0) {
    return (
      <Stack direction="row" spacing={2} alignItems="center">
        <CircularProgress size={18} />
        <Typography variant="body2" color="text.secondary">
          Peer se device list mangwa rahe hain...
        </Typography>
      </Stack>
    );
  }

  return (
    <Stack direction={dense ? 'column' : 'row'} spacing={2} flexWrap="wrap" useFlexGap>
      <FormControl size="small" sx={{ minWidth: 220 }}>
        <InputLabel id="camera-select-label">
          <Videocam fontSize="small" sx={{ verticalAlign: 'middle', mr: 0.5 }} />
          Camera
        </InputLabel>
        <Select
          labelId="camera-select-label"
          label="Camera"
          value={selectedCameraId || ''}
          onChange={(e) => onCameraChange(e.target.value)}
          displayEmpty
        >
          {cameras.length === 0 && (
            <MenuItem value="" disabled>No camera found</MenuItem>
          )}
          {cameras.map((c) => (
            <MenuItem key={c.deviceId} value={c.deviceId}>{c.label}</MenuItem>
          ))}
        </Select>
      </FormControl>

      <FormControl size="small" sx={{ minWidth: 220 }}>
        <InputLabel id="mic-select-label">
          <Mic fontSize="small" sx={{ verticalAlign: 'middle', mr: 0.5 }} />
          Microphone
        </InputLabel>
        <Select
          labelId="mic-select-label"
          label="Microphone"
          value={selectedMicId || ''}
          onChange={(e) => onMicChange(e.target.value)}
          displayEmpty
        >
          {mics.length === 0 && (
            <MenuItem value="" disabled>No microphone found</MenuItem>
          )}
          {mics.map((m) => (
            <MenuItem key={m.deviceId} value={m.deviceId}>{m.label}</MenuItem>
          ))}
        </Select>
      </FormControl>
    </Stack>
  );
}