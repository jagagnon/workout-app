import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque } from "next/font/google";
import { TabBar } from "./components/TabBar";
import "./globals.css";

const body = Bricolage_Grotesque({ subsets: ["latin"], axes: ["opsz"], variable: "--font-body" });

export const metadata: Metadata = {
  title: "The Muscle-Up Project",
  description: "Strength actuals, trending to bodyweight.",
};

export const viewport: Viewport = { themeColor: "#eceef0" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={body.variable}>
      <body>
        {children}
        <TabBar />
      </body>
    </html>
  );
}
