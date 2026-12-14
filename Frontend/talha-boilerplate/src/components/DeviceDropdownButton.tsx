import { useState, useRef, useCallback } from 'react';
import { Menu, MenuItem, IconButton, ListItemIcon, ListItemText, Divider, Typography, CircularProgress } from '@mui/material';
import { Check } from '@mui/icons-material';

export interface DeviceDropdownButtonProps {
  icon: React.ReactNode;
  label: string;
  devices: { deviceId: string; label: string }[];
  selectedDeviceId?: string | null;
  onSelect: (deviceId: string) => void;
  onOpenRequest?: () => void; // fired right before menu opens — use to trigger remote device list fetch
  loading?: boolean;
  disabled?: boolean;
  className?: string;
}

/**
 * Button that shows a toggle-style look but opens a device-selection menu:
 * - Desktop: hover-capable devices also open on click; a short hover delay opens it too.
 * - Touch (mobile/Android): opens on LONG PRESS (500ms), short tap does nothing extra
 *   (parent's existing onClick toggle behavior, if any, stays separate).
 */
export function DeviceDropdownButton({
  icon,
  label,
  devices,
  selectedDeviceId,
  onSelect,
  onOpenRequest,
  loading = false,
  disabled = false,
  className,
}: DeviceDropdownButtonProps) {
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const openMenu = useCallback((el: HTMLElement) => {
    onOpenRequest?.();
    setAnchorEl(el);
  }, [onOpenRequest]);

  const closeMenu = useCallback(() => setAnchorEl(null), []);

  // ─── Desktop: click opens immediately ───────────────────────
  const handleClick = useCallback((e: React.MouseEvent<HTMLElement>) => {
    e.stopPropagation();
    openMenu(e.currentTarget);
  }, [openMenu]);

  // ─── Desktop: hover also opens after a short delay (300ms) ──
  const handleMouseEnter = useCallback((e: React.MouseEvent<HTMLElement>) => {
    const target = e.currentTarget;
    hoverTimer.current = setTimeout(() => openMenu(target), 300);
  }, [openMenu]);

  const handleMouseLeave = useCallback(() => {
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
  }, []);

  // ─── Touch: long-press (500ms) opens the menu ────────────────
  const handleTouchStart = useCallback((e: React.TouchEvent<HTMLElement>) => {
    const target = e.currentTarget;
    longPressTimer.current = setTimeout(() => openMenu(target), 500);
  }, [openMenu]);

  const handleTouchEnd = useCallback(() => {
    if (longPressTimer.current) clearTimeout(longPressTimer.current);
  }, []);

  return (
    <>
      <button
        type="button"
        className={className}
        disabled={disabled}
        onClick={handleClick}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        onContextMenu={(e) => e.preventDefault()} // long-press pe browser context-menu na khule
      >
        {icon}
        {label}
      </button>

      <Menu
        anchorEl={anchorEl}
        open={!!anchorEl}
        onClose={closeMenu}
        onClick={(e) => e.stopPropagation()}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        transformOrigin={{ vertical: 'top', horizontal: 'center' }}
      >
        <Typography variant="caption" sx={{ px: 2, py: 0.5, color: 'text.secondary', display: 'block' }}>
          Select {label}
        </Typography>
        <Divider />
        {loading && (
          <MenuItem disabled>
            <CircularProgress size={16} sx={{ mr: 1.5 }} /> Loading devices...
          </MenuItem>
        )}
        {!loading && devices.length === 0 && (
          <MenuItem disabled>No devices found</MenuItem>
        )}
        {!loading && devices.map((d) => (
          <MenuItem
            key={d.deviceId}
            selected={d.deviceId === selectedDeviceId}
            onClick={() => {
              onSelect(d.deviceId);
              closeMenu();
            }}
          >
            {d.deviceId === selectedDeviceId && (
              <ListItemIcon sx={{ minWidth: 28 }}>
                <Check fontSize="small" />
              </ListItemIcon>
            )}
            <ListItemText inset={d.deviceId !== selectedDeviceId}>{d.label}</ListItemText>
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}