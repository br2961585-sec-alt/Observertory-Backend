import "./globals.css";
import { AuthProvider } from "../context/AuthContext";
import { ObservatoryProvider } from "../context/ObservatoryContext";
import ChatWidget from "../components/chat/ChatWidget";

export const metadata = {
  title: "Observatory // System & Application Telemetry",
  description:
    "Spatial radial telemetry visualizer, per-user security watchlist, CVE advisories, and Gemini AI assistant.",
};

const themeInitScript = `
(function() {
  try {
    var saved = window.localStorage.getItem('observatory-theme');
    var theme = (saved === 'dark' || saved === 'light')
      ? saved
      : (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    document.documentElement.dataset.theme = theme;
  } catch (e) {}
})();
`;

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning className="h-full antialiased">
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-full flex flex-col bg-[var(--background)] text-[var(--foreground)]">
        <AuthProvider>
          <ObservatoryProvider>
            {children}
            <ChatWidget />
          </ObservatoryProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
