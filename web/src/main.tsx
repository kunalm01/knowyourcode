import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@xyflow/react/dist/style.css";
import "@fontsource-variable/fraunces/full.css";
import "@fontsource-variable/instrument-sans";
import "./styles.css";
import { loadTheme } from "./theme";
import { App } from "./App";

loadTheme();
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
