import React from "react";
import ReactDOM from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router";
import App from "./app/App";
import SessionManager from "./components/SessionManager";
import "./styles.css";

const router = createBrowserRouter([{ path: "*", element: <><SessionManager /><App /></> }]);

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <RouterProvider router={router} />
  </React.StrictMode>,
);
