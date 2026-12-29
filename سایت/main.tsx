import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
if (
  import.meta.env.PROD &&
  location.protocol !== "file:" &&
  "serviceWorker" in navigator
)
  navigator.serviceWorker.register("./sw.js").catch(console.warn);
import { english } from "./locale";
if (english) {
  document.documentElement.lang = "en";
  document.documentElement.dir = "ltr";
}
if (import.meta.env.VITE_PAGES !== "true" && location.protocol !== "file:") {
  const metric = (name: string) =>
    fetch("/api/" + name, {
      method: "POST",
      headers: { "X-Mo": "1", "Content-Type": "application/json" },
      body: "{}",
    }).catch(() => {});
  metric("visit");
  window.addEventListener("error", () => metric("error"), { once: true });
}
