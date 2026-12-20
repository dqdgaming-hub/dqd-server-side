import { MotionConfig } from "framer-motion";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { DialogProvider } from "./components/Dialogs";
import ErrorBoundary from "./components/ErrorBoundary";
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
                {/* A crash while drawing a page shows a friendly screen and is reported to Vitals → Crash reports. */}
                <ErrorBoundary>
                  {/* Themed confirm / alert / prompt dialogs (useConfirm, useAlert, usePrompt). */}
                  <DialogProvider>
                    <App />
                  </DialogProvider>
                </ErrorBoundary>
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

// Browser crashes (window.onerror, unhandled promise rejections) go to Vitals → Crash reports and Activity logs.
if (import.meta.env.PROD) reportErrors();

// Installable app: register the service worker in production builds only (never during `npm run dev`).
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => { navigator.serviceWorker.register("/sw.js").catch(() => {}); });
}
