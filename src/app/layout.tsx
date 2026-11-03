import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "RefillMe – 생필품 소진 예측 & 재구매 알림",
  description: "샴푸, 렌즈, 영양제가 떨어지기 전에 알려주고 사던 곳으로 바로 연결해 드려요.",
  icons: {
    icon: "/icons/192",
    apple: "/icons/180",
  },
  appleWebApp: {
    capable: true,
    title: "RefillMe",
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  themeColor: "#2f7f86",
};
export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        {children}
      </body>
    </html>
  );
}
