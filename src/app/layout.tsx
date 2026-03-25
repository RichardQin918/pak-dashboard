import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "PakDashboard",
  description: "Package order manage system",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        {children}
      </body>
    </html>
  );
}


/* Sample Order Details */
// Project Title: Fitness Smartwatch Retail Box

// Brand: Fitbit

// Dimensions: 110 × 110 × 60 mm

// Materials: Rigid paperboard (1000gsm) + molded pulp insert

// Finish/Print: Matte lamination, spot UV logo, debossed pattern

// Quantity: 60,000 units

// Target Date: 2026-06-10

// Project Background: Launch of a new mid-range fitness smartwatch targeting younger users

// Constraints: Must secure device and accessories without plastic; eco-friendly requirement

// Notes to Manufacturer: Ensure precise fit for charging cable compartment; maintain color consistency across batches (Pantone Cool Gray series)
