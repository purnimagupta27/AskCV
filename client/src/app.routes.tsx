import { createBrowserRouter, Navigate } from "react-router";
import Auth from "./features/auth/pages/Auth";
import LandingPage from "./features/landing/LandingPage";
import { InterviewInput, InterviewLayout, InterviewResult } from "./features/interview/InterviewPages";

export const router = createBrowserRouter([
  { path: "/", element: <LandingPage /> },
  {
    path: "/auth",
    element: <Auth />,
  },
  {
    path: "/interview",
    element: <InterviewLayout />,
    children: [
      { index: true, element: <InterviewInput /> },
      { path: "result", element: <InterviewResult /> },
    ],
  },
  { path: "*", element: <Navigate to="/auth" replace /> },
]);
