import type { Metadata, Viewport } from 'next';
import './globals.css';
import { Providers } from './providers';

export const metadata: Metadata = {
  title: {
    default: 'Bustix — Premium intercity bus travel in Sri Lanka',
    template: '%s · Bustix',
  },
  description:
    'Book luxury intercity buses across Sri Lanka with Bustix. Pick your exact seat in an interactive 3D cabin, pay securely and receive instant QR e-tickets.',
  keywords: ['Sri Lanka bus', 'bus tickets', 'intercity travel', 'Colombo to Kandy', 'Bustix', 'seat booking'],
  metadataBase: new URL('http://localhost:3000'),
  openGraph: {
    title: 'Bustix — Premium intercity bus travel in Sri Lanka',
    description: 'Pick your seat in 3D, pay securely and travel Sri Lanka in comfort.',
    type: 'website',
  },
};

export const viewport: Viewport = {
  themeColor: '#2e1548',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  colorScheme: 'light',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,500;0,9..144,600;0,9..144,700;1,9..144,500;1,9..144,600&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen font-sans">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
