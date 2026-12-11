// src/pages/SfuTest/components/InviteLinkModal.tsx
import React, { useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { ToastMsgs } from '@/api/toastUtils';

interface InviteLinkModalProps {
  isOpen: boolean;
  onClose: () => void;
  roomId: string;
  token: string;
  baseUrl?: string;
}

export const InviteLinkModal: React.FC<InviteLinkModalProps> = ({
  isOpen,
  onClose,
  roomId,
  token,
  baseUrl,
}) => {
  const [showToken, setShowToken] = useState(false);

  const inviteUrl = useMemo(() => {
    if (!token) return '';
    const origin = baseUrl || (typeof window !== 'undefined' ? window.location.origin : '');
    const params = new URLSearchParams({ token, room: roomId });
    return `${origin}/client?${params.toString()}`;
  }, [baseUrl, token, roomId]);

  const qrSize = inviteUrl.length > 300 ? 300 : 256;

  const copy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      ToastMsgs.success(`✅ ${label} copied`);
    } catch {
      const el = document.createElement('textarea');
      el.value = text;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      ToastMsgs.success(`✅ ${label} copied`);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
      onClick={onClose}
    >
      <div
        className="bg-[#0f0f13] border border-white/10 rounded-2xl w-full max-w-md max-h-[90vh] overflow-hidden shadow-[0_0_50px_rgba(0,0,0,0.8)] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-5 bg-gradient-to-r from-blue-900/20 to-purple-900/20 border-b border-white/5 shrink-0">
          <div>
            <h2 className="text-lg font-black text-white tracking-wider">INVITE PEER</h2>
            <p className="text-xs text-blue-300/70 font-mono">ROOM: {roomId}</p>
          </div>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-white hover:bg-white/10 p-2 rounded-lg transition-colors"
            aria-label="Close"
          >
            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
              <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
            </svg>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 flex flex-col items-center gap-5">
          {!token ? (
            <div className="text-center py-10">
              <p className="text-rose-400 font-bold">No token available</p>
              <p className="text-gray-500 text-sm mt-1">Connect the WebSocket first.</p>
            </div>
          ) : (
            <>
              <div className="bg-white p-4 rounded-2xl shadow-[0_0_30px_rgba(59,130,246,0.3)]">
                <QRCodeSVG
                  value={inviteUrl}
                  size={qrSize}
                  level="M"
                  includeMargin={false}
                  bgColor="#ffffff"
                  fgColor="#000000"
                />
              </div>
              <p className="text-xs text-gray-500 text-center -mt-1">
                Scan with any phone camera to join
              </p>

              <div className="w-full">
                <label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest mb-1 block">
                  Invite Link
                </label>
                <div className="flex gap-2">
                  <input
                    readOnly
                    value={inviteUrl}
                    onFocus={(e) => e.currentTarget.select()}
                    className="flex-1 bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-xs text-gray-300 font-mono focus:outline-none focus:border-blue-500/50 truncate"
                  />
                  <button
                    onClick={() => copy(inviteUrl, 'Invite link')}
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-xl transition-colors whitespace-nowrap"
                  >
                    Copy
                  </button>
                </div>
              </div>

              <div className="w-full">
                <button
                  onClick={() => setShowToken((s) => !s)}
                  className="text-[10px] font-bold text-gray-500 uppercase tracking-widest hover:text-gray-300 flex items-center gap-1"
                >
                  {showToken ? '▾' : '▸'} Raw Token
                </button>
                {showToken && (
                  <div className="mt-2 flex gap-2">
                    <textarea
                      readOnly
                      value={token}
                      rows={2}
                      className="flex-1 bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-[10px] text-gray-400 font-mono focus:outline-none resize-none"
                    />
                    <button
                      onClick={() => copy(token, 'Token')}
                      className="px-3 py-2 bg-white/5 hover:bg-white/10 text-gray-300 text-xs font-bold rounded-xl border border-white/10 transition-colors"
                    >
                      Copy
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        <div className="bg-[#111115] border-t border-white/5 p-4 shrink-0">
          <button
            onClick={onClose}
            className="w-full py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-white text-sm font-bold transition-colors border border-white/10"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};