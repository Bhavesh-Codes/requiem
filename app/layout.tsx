import type { Metadata } from "next";
import { fontClassName } from "@/components/landing/fonts";
import "./globals.css";
import "katex/dist/katex.min.css";
import { ConvexClientProvider } from "./ConvexClientProvider";
import { Toaster } from "sonner";

export const metadata: Metadata = {
  title: "Kitaabi — AI Learning Canvas",
  description:
    "Take handwritten and typed notes, and revise with an AI grounded in them.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={fontClassName}>
      <body className="bg-white text-black antialiased">
        <ConvexClientProvider>{children}</ConvexClientProvider>
        <Toaster richColors position="bottom-right" />
      </body>
    </html>
  );
}
