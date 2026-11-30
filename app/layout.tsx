import "./globals.css";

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
        className="bg-slate-50 text-slate-900 antialiased"
      >
        {children}
      </body>
    </html>
  );
}