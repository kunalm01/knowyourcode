import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/fraunces/full.css";
import "@fontsource-variable/instrument-sans";
import "./styles.css";
import { loadTheme } from "./theme";
import { followPointer } from "./motion";
import { App } from "./App";

loadTheme();
followPointer();
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
