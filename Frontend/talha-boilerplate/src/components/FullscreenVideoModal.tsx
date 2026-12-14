import React, { useEffect, useRef, useState } from 'react';

interface DeviceOption {
  deviceId: string;
  label: string;
}

interface FullscreenVideoModalProps {
  open: boolean;
  onClose: () => void;
  stream: MediaStream | null;
  title?: string;
  isLocal?: boolean;
  selectedCameraId?: string;
  selectedMicId?: string;
  onCameraChange?: (deviceId: string) => void;
  onMicChange?: (deviceId: string) => void;
  cameraOptions?: DeviceOption[];
  micOptions?: DeviceOption[];
  loadingRemoteDevices?: boolean;
}

export const FullscreenVideoModal = ({
  open,
  onClose,
  stream,
  title,
  isLocal = false,
  selectedCameraId,
  selectedMicId,
  onCameraChange,
  onMicChange,
  cameraOptions,
  micOptions,
  loadingRemoteDevices = false,
}: FullscreenVideoModalProps) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [videoReady, setVideoReady] = useState(false);

  // ✅ FIX — jab stream change ho / modal khule, video element ko naya srcObject do
  // aur SAFELY play() try karo (autoplay policies ke liye retry)
  useEffect(() => {
    if (!open) { setVideoReady(false); return; }
    const el = videoRef.current;
    if (!el) return;

    if (el.srcObject !== stream) {
      el.srcObject = stream || null;
    }
    if (stream) {
      el.play().catch(() => {
        // kai browsers pe pehli koshish fail hoti hai — chhota retry
        setTimeout(() => el.play().catch(() => { }), 250);
      });
    }
  }, [open, stream]);

  // Escape se band karo
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // ✅ FIX — tap/click pe dobara play koshish (kabhi kabhi browser autoplay rok deta hai)
  const tryPlay = () => {
    const el = videoRef.current;
    if (el && stream) el.play().catch(() => { });
  };

  if (!open) return null;

  const showLoading = !videoReady && !!stream;

  return (
    <div className="fixed inset-0 z-[60] bg-black/95 flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 bg-black/60 border-b border-white/10 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0"></span>
          <span className="text-white text-sm font-bold truncate">
            {title || (isLocal ? 'You (Local)' : 'Remote Feed')}
          </span>
        </div>
        <button
          className="text-gray-400 hover:text-white hover:bg-white/10 p-2 rounded-lg transition-colors shrink-0"
          onClick={onClose}
          title="Close fullscreen"
        >
          <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
            <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
          </svg>
        </button>
      </div>

      {/* Video area */}
      <div className="flex-1 relative flex items-center justify-center overflow-hidden" onClick={tryPlay}>
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted={isLocal}
          className="w-full h-full object-contain bg-black"
          onLoadedMetadata={() => { tryPlay(); setVideoReady(true); }}   // ✅ FIX
          onPlaying={() => setVideoReady(true)}                          // ✅ FIX
        />

        {/* Spinner — ✅ FIX pointerEvents 'none' taake video/tap retry block na ho */}
        {showLoading && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/40" style={{ pointerEvents: 'none' }}>
            <span className="loading loading-spinner loading-lg text-blue-500"></span>
            <span className="text-xs text-gray-400 mt-3 uppercase tracking-widest">Connecting to stream...</span>
          </div>
        )}

        {!stream && (
          <div className="absolute inset-0 flex items-center justify-center">
            <p className="text-gray-500 text-sm">No stream available</p>
          </div>
        )}
      </div>

      {/* Device switchers */}
      {(onCameraChange || onMicChange) && (
        <div className="flex flex-wrap items-center justify-center gap-3 px-4 py-3 bg-black/60 border-t border-white/10 shrink-0">
          {onCameraChange && (
            <label className="flex items-center gap-2 text-xs text-gray-400">
              <span className="font-bold uppercase tracking-widest">Cam</span>
              <select
                className="bg-black/60 border border-white/10 rounded-lg px-3 py-1.5 text-white text-xs max-w-[220px]"
                value={selectedCameraId || ''}
                onChange={(e) => onCameraChange(e.target.value)}
              >
                {(cameraOptions && cameraOptions.length > 0)
                  ? cameraOptions.map((c) => (
                      <option key={c.deviceId} value={c.deviceId}>{c.label || c.deviceId.slice(0, 8)}</option>
                    ))
                  : <option value="">{loadingRemoteDevices ? 'Loading devices...' : 'No cameras reported'}</option>}
              </select>
            </label>
          )}
          {onMicChange && (
            <label className="flex items-center gap-2 text-xs text-gray-400">
              <span className="font-bold uppercase tracking-widest">Mic</span>
              <select
                className="bg-black/60 border border-white/10 rounded-lg px-3 py-1.5 text-white text-xs max-w-[220px]"
                value={selectedMicId || ''}
                onChange={(e) => onMicChange(e.target.value)}
              >
                {(micOptions && micOptions.length > 0)
                  ? micOptions.map((m) => (
                      <option key={m.deviceId} value={m.deviceId}>{m.label || m.deviceId.slice(0, 8)}</option>
                    ))
                  : <option value="">{loadingRemoteDevices ? 'Loading devices...' : 'No mics reported'}</option>}
              </select>
            </label>
          )}
        </div>
      )}
    </div>
  );
};

export default FullscreenVideoModal;