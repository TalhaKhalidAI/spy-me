import { lazy } from "react";
import { Navigate } from "react-router-dom";
import { withGuest, withAuth } from "@/HOCS/authHocCookies";

const Login = lazy(() => import("../../pages/Login/index"));
const Signup = lazy(() => import("../../pages/Signup/index"));
const NotFound = lazy(() => import("../../pages/NotFound/index"));
const SfuDashboardPage = withAuth(lazy(() => import("../../pages/SfuDashboard/index")));
const SfuClientPage = lazy(() => import("../../pages/SfuClientDshboard"));

const GuestLogin = withGuest(Login);
const GuestSignup = withGuest(Signup);

export const routeSlice = [
  {
    path: "/",
    component: () => <Navigate to="/login" replace />,
  },
  {
    path: "/login",
    component: GuestLogin,
  },
  {
    path: "/signup",
    component: GuestSignup,
  },
  {
    path: "/sfu/*",
    component: SfuDashboardPage,
  },
  {
    path: "/client",
    component: SfuClientPage,
  },
  {
    path: "*",
    component: NotFound,
  },
];