import "./globals.css";
import CopyrightFooter from "../components/CopyrightFooter";

export const metadata = {
  title: "Axiom Math Engine",
  description: "Adaptive South African Mathematics Learning",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        suppressHydrationWarning
        className="flex min-h-screen flex-col overflow-x-hidden bg-slate-50 text-slate-900 antialiased"
      >
        <div className="flex flex-1 flex-col">{children}</div>
        <CopyrightFooter />
      </body>
    </html>
  );
}
