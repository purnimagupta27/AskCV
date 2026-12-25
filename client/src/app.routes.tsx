import { createBrowserRouter, Navigate } from "react-router";
import LandingPage from "./features/landing/LandingPage";
import { MyReports } from "./features/interview/MyReports";
import { MyProfile } from "./features/auth/MyProfile";
import { useAppSelector } from "./utils/auth-store";
import { InterviewInput, InterviewLayout, InterviewResult } from "./features/interview/InterviewPages";

function HomeRoute() {
  const { user, status } = useAppSelector(state => state.auth);
  if (status === "ready" && user) return <Navigate to="/interview" replace />;
  return <LandingPage />;
}

export const router = createBrowserRouter([
  { path: "/", element: <HomeRoute /> },
  { path: "/me", element: <MyProfile /> },
  {
    path: "/interview",
    element: <InterviewLayout />,
    children: [
      { index: true, element: <InterviewInput /> },
      { path: "result", element: <InterviewResult /> },
      { path: "reports", element: <MyReports /> },
      { path: "reports/:id", element: <InterviewResult /> },
    ],
  },
  { path: "*", element: <Navigate to="/" replace /> },
]);


