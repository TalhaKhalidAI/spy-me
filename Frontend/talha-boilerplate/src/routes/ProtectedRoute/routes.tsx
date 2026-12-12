import { lazy } from "react";
import { hocComponentCookies } from "@/HOCS/authHocCookies";
import { Navigate } from "react-router-dom";

const NotFound = lazy(() => import("../../pages/NotFound/index"));
const ProtectedNotFound = hocComponentCookies(NotFound);

const MainRoute = lazy(() => import("../../pages/SfuDashboard"));
const ProtectedMainRoute = hocComponentCookies(MainRoute);

const AdminUsersRoute = lazy(() => import("../../pages/AdminUsers/index"));
const ProtectedAdminUsers = hocComponentCookies(AdminUsersRoute);

export const routeSlice = [
  {
    path: "",
    component: () => <Navigate to="/sfu/dashboard" replace />,
  },
  {
    path: "dashboard",
    component: ProtectedMainRoute,
  },
  {
    path: "admin/users",
    component: ProtectedAdminUsers,
  },
{
    path: "*",
    component: () => <Navigate to="/sfu" replace />, // or "/405" if you have a 405 route defined in HomeRoute/routes.tsx
  },
];