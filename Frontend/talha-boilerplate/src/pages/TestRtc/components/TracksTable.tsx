// src/pages/TestRtc/components/TracksTable.tsx

import React from 'react';
import { useTracks, useEnableTrack, useRemoveTrack } from '../query';
import type { Track } from '../types';
import {
  Box,
  TextField,
  Button,
  Chip,
  Alert,
  CircularProgress,
} from '@mui/material';
import {
  Refresh as RefreshIcon,
  CheckCircle as CheckCircleIcon,
  Cancel as CancelIcon
} from '@mui/icons-material';
import { DataGridTable, type DataGridColumn } from '../../../components/DataGridTable';

interface TracksTableProps {
  selectedPeer: string;
  setSelectedPeer: (peer: string) => void;
}

export function TracksTable({ selectedPeer, setSelectedPeer }: TracksTableProps) {
  const tracksQuery = useTracks(selectedPeer);
  const enableTrack = useEnableTrack();
  const removeTrack = useRemoveTrack();

  if (!selectedPeer) {
    return (
      <Alert severity="info" sx={{ mt: 2 }}>
        Enter a peer ID to view tracks.
      </Alert>
    );
  }

  if (tracksQuery.isLoading) {
    return (
      <Box display="flex" justifyContent="center" alignItems="center" height={128}>
        <CircularProgress />
      </Box>
    );
  }

  const tracks = tracksQuery.data?.tracks || [];
  const columns: DataGridColumn<Track>[] = [
    {
      key: 'track_id',
      label: 'Track ID',
      render: (trackId: string) => (
        <span className="font-mono text-sm">{trackId.substring(0, 12)}...</span>
      ),
    },
    {
      key: 'kind',
      label: 'Kind',
      render: (kind: string) => (
        <Chip label={kind} size="small" color={kind === 'video' ? 'info' : 'success'} />
      ),
    },
    {
      key: 'enabled',
      label: 'Status',
      render: (enabled: boolean) => (
        <Chip
          icon={enabled ? <CheckCircleIcon /> : <CancelIcon />}
          label={enabled ? 'Enabled' : 'Disabled'}
          size="small"
          color={enabled ? 'success' : 'error'}
          variant="outlined"
        />
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      sortable: false,
      searchable: false,
      render: (_value: unknown, track: Track) => (
        <div className="flex flex-wrap gap-2">
          <Button
            size="small"
            variant="outlined"
            color={track.enabled ? 'warning' : 'success'}
            onClick={() => enableTrack.mutate({
              peerId: selectedPeer,
              trackId: track.track_id,
              enabled: !track.enabled,
            })}
            disabled={enableTrack.isPending}
          >
            {track.enabled ? 'Disable' : 'Enable'}
          </Button>
          <Button
            size="small"
            variant="outlined"
            color="error"
            onClick={() => {
              if (confirm(`Remove track "${track.track_id}"?`)) {
                removeTrack.mutate({ peerId: selectedPeer, trackId: track.track_id });
              }
            }}
            disabled={removeTrack.isPending}
          >
            Remove
          </Button>
        </div>
      ),
    },
  ];

  return (
    <Box>
      <Box display="flex" gap={2} mb={4}>
        <TextField
          fullWidth
          size="small"
          label="Peer ID"
          value={selectedPeer}
          onChange={(e) => setSelectedPeer(e.target.value)}
        />
        <Button
          variant="contained"
          color="secondary"
          startIcon={tracksQuery.isFetching ? <CircularProgress size={20} color="inherit" /> : <RefreshIcon />}
          onClick={() => tracksQuery.refetch()}
          disabled={tracksQuery.isFetching}
          sx={{ minWidth: 120 }}
        >
          Refresh
        </Button>
      </Box>

      <DataGridTable
        columns={columns}
        data={tracks}
        rowKey="track_id"
        itemsPerPage={10}
        autoDiscoverColumns={false}
        searchPlaceholder="Search tracks..."
        emptyMessage="No tracks found for this peer."
        maxHeight="min(60vh, 480px)"
      />
    </Box>
  );
}