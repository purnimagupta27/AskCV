import { createBrowserRouter, Navigate } from "react-router";
import Auth from "./features/auth/pages/Auth";

export const router = createBrowserRouter([
  { path: "/", element: <Navigate to="/auth" replace /> },
  {
    path: "/auth",
    element: <Auth />,
  },
  { path: "*", element: <Navigate to="/auth" replace /> },
]);
