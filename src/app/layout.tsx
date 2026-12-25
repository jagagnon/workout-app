import type { Metadata, Viewport } from "next";
import { Karla } from "next/font/google";
import { TabBar } from "./components/TabBar";
import "./globals.css";

const body = Karla({ subsets: ["latin"], variable: "--font-body" });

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
