import { useState } from 'react';
import {
  Box,
  Button,
  Container,
  Typography,
  IconButton,
  Menu,
  MenuItem,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  Alert,
} from '@mui/material';
import {
  MoreVert as MoreVertIcon,
  Add as AddIcon,
} from '@mui/icons-material';
import { motion } from 'framer-motion';
import { useGetAllUsers, useCreateUserMutation, useUpdatePasswordMutation } from './query';
import { toast } from 'react-toastify';
import { useAuthStore } from '../../store/authStore';
import { Navigate } from 'react-router-dom';
import { DataGridTable, type DataGridColumn } from '../../components/DataGridTable';

interface AdminUserRow extends Record<string, unknown> {
  id: string | number;
  username?: string;
  email?: string;
  role: string;
}

export default function AdminUsers() {
  const { user } = useAuthStore();
  if (user?.role !== 'ADMIN') {
    return <Navigate to="/sfu" replace />;
  }

  const { data: users, isLoading, error } = useGetAllUsers();
  
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
  const [selectedUser, setSelectedUser] = useState<any>(null);
  const openMenu = Boolean(anchorEl);
  
  // Modals state
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);
  
  // Form States
  const [createData, setCreateData] = useState({ username: '', email: '', password: '', role: 'USER' });
  const [newPassword, setNewPassword] = useState('');

  const createUserMut = useCreateUserMutation();
  const updatePasswordMut = useUpdatePasswordMutation();

  const handleActionClick = (event: React.MouseEvent<HTMLElement>, user: any) => {
    setAnchorEl(event.currentTarget);
    setSelectedUser(user);
  };

  const handleCloseMenu = () => {
    setAnchorEl(null);
  };

  const handleCreateSubmit = () => {
    createUserMut.mutate(createData, {
      onSuccess: () => {
        toast.success("User created successfully!");
        setIsCreateModalOpen(false);
        setCreateData({ username: '', email: '', password: '', role: 'USER' });
      },
      onError: (err: any) => {
        toast.error(err?.response?.data?.message || "Failed to create user");
      }
    });
  };

  const handlePasswordSubmit = () => {
    if (!selectedUser) return;
    updatePasswordMut.mutate({ id: selectedUser.id, password: newPassword }, {
      onSuccess: () => {
        toast.success("Password updated successfully!");
        setIsPasswordModalOpen(false);
        setNewPassword('');
        handleCloseMenu();
      },
      onError: (err: any) => {
        toast.error(err?.response?.data?.message || "Failed to update password");
      }
    });
  };

  const userColumns: DataGridColumn<AdminUserRow>[] = [
    { key: 'username', label: 'Username', sortable: true },
    { key: 'email', label: 'Email', sortable: true },
    {
      key: 'role',
      label: 'Role',
      sortable: true,
      render: (role: string) => (
        <span className={`badge badge-sm ${role === 'ADMIN' ? 'badge-primary' : 'badge-ghost'}`}>
          {role}
        </span>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      sortable: false,
      searchable: false,
      align: 'right',
      render: (_value: unknown, row: AdminUserRow) => (
        <IconButton
          aria-label={`Actions for ${row.username}`}
          sx={{ color: 'inherit' }}
          onClick={(event) => handleActionClick(event, row)}
        >
          <MoreVertIcon />
        </IconButton>
      ),
    },
  ];

  return (
    <Box sx={{
      minHeight: '100vh',
      background: 'linear-gradient(135deg, #0f0c29 0%, #302b63 50%, #24243e 100%)',
      p: { xs: 2, md: 4 },
      color: 'white',
      paddingTop: '80px' // Leave space for a navbar if present
    }}>
      <Container maxWidth="lg">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
        >
          <Box display="flex" justifyContent="space-between" alignItems="center" mb={4}>
            <Typography variant="h4" fontWeight={700}>
              User Management
            </Typography>
            <Button
              variant="contained"
              startIcon={<AddIcon />}
              onClick={() => setIsCreateModalOpen(true)}
              sx={{
                background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
                '&:hover': { background: 'linear-gradient(135deg, #5a6fd8 0%, #6a4190 100%)' }
              }}
            >
              Add User
            </Button>
          </Box>

          {error && (
            <Alert severity="error" sx={{ mb: 3 }}>
              Failed to load users. Please ensure you are an Admin.
            </Alert>
          )}

          <div className="rounded-box border border-white/10 bg-white/5 p-2 backdrop-blur-xl">
            <DataGridTable
              columns={userColumns}
              data={users ?? []}
              rowKey="id"
              themeMode="dark"
              isLoading={isLoading}
              autoDiscoverColumns={false}
              itemsPerPage={10}
              searchPlaceholder="Search users..."
              emptyMessage="No users found."
              maxHeight="min(65vh, 640px)"
              className="text-white"
            />
          </div>
        </motion.div>
      </Container>

      {/* Action Menu */}
      <Menu
        anchorEl={anchorEl}
        open={openMenu}
        onClose={handleCloseMenu}
        PaperProps={{
          sx: { background: '#24243e', color: 'white', border: '1px solid rgba(255,255,255,0.1)' }
        }}
      >
        <MenuItem onClick={() => { setIsPasswordModalOpen(true); handleCloseMenu(); }}>
          Change Password
        </MenuItem>
      </Menu>

      {/* Create User Dialog */}
      <Dialog open={isCreateModalOpen} onClose={() => setIsCreateModalOpen(false)} PaperProps={{
        sx: { background: '#24243e', color: 'white', border: '1px solid rgba(255,255,255,0.1)', minWidth: '400px' }
      }}>
        <DialogTitle>Create New User</DialogTitle>
        <DialogContent sx={{ display: 'flex', flexDir: 'column', gap: 2, pt: 1 }}>
          <TextField
            label="Username"
            variant="outlined"
            fullWidth
            value={createData.username}
            onChange={(e) => setCreateData({ ...createData, username: e.target.value })}
            sx={{ mt: 2, '& .MuiOutlinedInput-root': { color: 'white', '& fieldset': { borderColor: 'rgba(255,255,255,0.3)' } }, '& .MuiInputLabel-root': { color: 'rgba(255,255,255,0.7)' } }}
          />
          <TextField
            label="Email"
            variant="outlined"
            fullWidth
            value={createData.email}
            onChange={(e) => setCreateData({ ...createData, email: e.target.value })}
            sx={{ mt: 2, '& .MuiOutlinedInput-root': { color: 'white', '& fieldset': { borderColor: 'rgba(255,255,255,0.3)' } }, '& .MuiInputLabel-root': { color: 'rgba(255,255,255,0.7)' } }}
          />
          <TextField
            label="Password"
            type="password"
            variant="outlined"
            fullWidth
            value={createData.password}
            onChange={(e) => setCreateData({ ...createData, password: e.target.value })}
            sx={{ mt: 2, '& .MuiOutlinedInput-root': { color: 'white', '& fieldset': { borderColor: 'rgba(255,255,255,0.3)' } }, '& .MuiInputLabel-root': { color: 'rgba(255,255,255,0.7)' } }}
          />
          {/* Simple role selector */}
          <TextField
            label="Role"
            select
            SelectProps={{ native: true }}
            variant="outlined"
            fullWidth
            value={createData.role}
            onChange={(e) => setCreateData({ ...createData, role: e.target.value })}
            sx={{ mt: 2, '& .MuiOutlinedInput-root': { color: 'white', '& fieldset': { borderColor: 'rgba(255,255,255,0.3)' } }, '& .MuiInputLabel-root': { color: 'rgba(255,255,255,0.7)' }, '& option': { color: 'black' } }}
          >
            <option value="USER">USER</option>
            <option value="ADMIN">ADMIN</option>
          </TextField>
        </DialogContent>
        <DialogActions sx={{ p: 2, pt: 0 }}>
          <Button onClick={() => setIsCreateModalOpen(false)} sx={{ color: 'rgba(255,255,255,0.7)' }}>Cancel</Button>
          <Button variant="contained" onClick={handleCreateSubmit} disabled={createUserMut.isPending} sx={{ background: '#667eea', '&:hover': { background: '#5a6fd8' } }}>
            {createUserMut.isPending ? 'Creating...' : 'Create'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Change Password Dialog */}
      <Dialog open={isPasswordModalOpen} onClose={() => setIsPasswordModalOpen(false)} PaperProps={{
        sx: { background: '#24243e', color: 'white', border: '1px solid rgba(255,255,255,0.1)', minWidth: '400px' }
      }}>
        <DialogTitle>Change Password for {selectedUser?.username}</DialogTitle>
        <DialogContent sx={{ display: 'flex', flexDir: 'column', gap: 2, pt: 1 }}>
          <TextField
            label="New Password"
            type="password"
            variant="outlined"
            fullWidth
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            sx={{ mt: 2, '& .MuiOutlinedInput-root': { color: 'white', '& fieldset': { borderColor: 'rgba(255,255,255,0.3)' } }, '& .MuiInputLabel-root': { color: 'rgba(255,255,255,0.7)' } }}
          />
        </DialogContent>
        <DialogActions sx={{ p: 2, pt: 0 }}>
          <Button onClick={() => setIsPasswordModalOpen(false)} sx={{ color: 'rgba(255,255,255,0.7)' }}>Cancel</Button>
          <Button variant="contained" onClick={handlePasswordSubmit} disabled={updatePasswordMut.isPending} sx={{ background: '#667eea', '&:hover': { background: '#5a6fd8' } }}>
            {updatePasswordMut.isPending ? 'Updating...' : 'Update'}
          </Button>
        </DialogActions>
      </Dialog>

    </Box>
  );
}
