import { ProjectReview } from "./features/interview/ProjectReview";
import { createBrowserRouter, Navigate } from "react-router";
import LandingPage from "./features/landing/LandingPage";
import { InterviewInput, InterviewLayout, InterviewResult } from "./features/interview/InterviewPages";

export const router = createBrowserRouter([
  { path: "/", element: <LandingPage /> },
  {
    path: "/interview",
    element: <InterviewLayout />,
    children: [
      { index: true, element: <InterviewInput /> },
      { path: "result/:runId", element: <ProjectReview /> },
      { path: "result", element: <InterviewResult /> },
    ],
  },
  { path: "*", element: <Navigate to="/" replace /> },
]);
