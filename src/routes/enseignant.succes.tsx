import { createFileRoute, Navigate } from "@tanstack/react-router";

export const Route = createFileRoute("/enseignant/succes")({
  component: SuccesRedirect,
});

function SuccesRedirect() {
  return <Navigate to="/enseignant/classement" replace />;
}
