import { MotionConfig } from "framer-motion";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { DialogProvider } from "./components/Dialogs";
import { AuthProvider, SiteProvider, ThemeProvider, ToastProvider } from "./lib/context";
import { installKeyboardAvoidance } from "./lib/keyboard";
import { reportErrors } from "./lib/visitor";
import "./styles/app.css";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <BrowserRouter>
      <ThemeProvider>
        <ToastProvider>
          <SiteProvider>
            <AuthProvider>
              {/* Honour the OS "reduce motion" setting for every Framer Motion animation. */}
              <MotionConfig reducedMotion="user">
                {/* Themed confirm / alert / prompt dialogs (useConfirm, useAlert, usePrompt). */}
                <DialogProvider>
                  <App />
                </DialogProvider>
              </MotionConfig>
            </AuthProvider>
          </SiteProvider>
        </ToastProvider>
      </ThemeProvider>
    </BrowserRouter>
  </StrictMode>
);

// Keep focused fields above the on-screen keyboard on phones and tablets.
installKeyboardAvoidance();

// Browser crashes are recorded in Activity logs (signed-in users and visitors alike).
if (import.meta.env.PROD) reportErrors();

// Installable app: register the service worker in production builds only (never during `npm run dev`).
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => { navigator.serviceWorker.register("/sw.js").catch(() => {}); });
}
