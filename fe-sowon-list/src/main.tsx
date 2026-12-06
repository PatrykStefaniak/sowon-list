import { RouterProvider } from "@tanstack/react-router";
import { createRoot } from "react-dom/client";
import { getRouter } from "./router";
import "./tailwind.css";
import "./styles.scss";

const root = document.getElementById("root");
if (!root) throw new Error("Missing app root");

createRoot(root).render(<RouterProvider router={getRouter()} />);
