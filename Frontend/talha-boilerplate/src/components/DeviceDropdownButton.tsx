import { useState, useRef, useCallback, useEffect } from 'react';
import { Menu, MenuItem, ListItemIcon, ListItemText, Divider, Typography, CircularProgress } from '@mui/material';
import { Check } from '@mui/icons-material';

export interface DeviceDropdownButtonProps {
  icon: React.ReactNode;
  label: string;
  devices: { deviceId: string; label: string }[];
  selectedDeviceId?: string | null;
  onSelect: (deviceId: string) => void;
  onTurnOff?: () => void;
  onClick?: (e: React.MouseEvent<HTMLElement>) => void;
  onOpenRequest?: () => void; // fired right before menu opens — use to trigger remote device list fetch
  loading?: boolean;
  disabled?: boolean;
  className?: string;
}

/**
 * Button that shows a toggle-style look and opens a device-selection menu:
 * - Click: triggers onClick only (does NOT open the menu).
 * - Desktop: hovering for 5000ms (5s) opens the menu.
 * - Touch (mobile/Android): long-press (500ms) opens the menu.
 */
export function DeviceDropdownButton({
  icon,
  label,
  devices,
  selectedDeviceId,
  onSelect,
  onTurnOff,
  onClick,
  onOpenRequest,
  loading = false,
  disabled = false,
  className,
}: DeviceDropdownButtonProps) {
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isLongPress = useRef(false);

  const clearTimers = useCallback(() => {
    if (hoverTimer.current) {
      clearTimeout(hoverTimer.current);
      hoverTimer.current = null;
    }
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearTimers();
  }, [clearTimers]);

  const openMenu = useCallback((el: HTMLElement) => {
    clearTimers();
    onOpenRequest?.();
    setAnchorEl(el);
  }, [clearTimers, onOpenRequest]);

  const closeMenu = useCallback(() => setAnchorEl(null), []);

  // ─── Click: only fire onClick toggle, never open menu ──────
  const handleClick = useCallback((e: React.MouseEvent<HTMLElement>) => {
    e.stopPropagation();
    if (isLongPress.current) {
      isLongPress.current = false;
      return;
    }
    onClick?.(e);
  }, [onClick]);

  // ─── Desktop: hover opens after 5s (5000ms) ───────────────
  const handleMouseEnter = useCallback((e: React.MouseEvent<HTMLElement>) => {
    if (disabled || anchorEl) return;
    const target = e.currentTarget;
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
    hoverTimer.current = setTimeout(() => openMenu(target), 900);
  }, [disabled, anchorEl, openMenu]);

  const handleMouseLeave = useCallback(() => {
    if (hoverTimer.current) {
      clearTimeout(hoverTimer.current);
      hoverTimer.current = null;
    }
  }, []);

  // ─── Touch: long-press (500ms) opens the menu ────────────────
  const handleTouchStart = useCallback((e: React.TouchEvent<HTMLElement>) => {
    if (disabled) return;
    isLongPress.current = false;
    const target = e.currentTarget;
    if (longPressTimer.current) clearTimeout(longPressTimer.current);
    longPressTimer.current = setTimeout(() => {
      isLongPress.current = true;
      openMenu(target);
    }, 500);
  }, [disabled, openMenu]);

  const handleTouchEnd = useCallback(() => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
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
        onContextMenu={(e) => e.preventDefault()}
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
        {onTurnOff && (
          <MenuItem
            selected={selectedDeviceId === 'off'}
            onClick={() => {
              onTurnOff();
              closeMenu();
            }}
          >
            {selectedDeviceId === 'off' && (
              <ListItemIcon sx={{ minWidth: 28 }}>
                <Check fontSize="small" />
              </ListItemIcon>
            )}
            <ListItemText inset={selectedDeviceId !== 'off'}>Turn Off</ListItemText>
          </MenuItem>
        )}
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