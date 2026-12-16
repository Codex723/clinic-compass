import type { Metadata, Viewport } from 'next';
import { Inter, Space_Grotesk } from 'next/font/google';
import './globals.css';
const inter=Inter({subsets:['latin'],variable:'--font-inter',display:'swap'});
const space=Space_Grotesk({subsets:['latin'],variable:'--font-space',display:'swap'});
export const metadata:Metadata={title:'Clinic Compass — Find an open clinic',description:'Open now, community-reported queue freshness, and a device-only QR visit slip. Demo data. Not for emergencies.',manifest:'/manifest.webmanifest',icons:{icon:'/icon.svg'}};
export const viewport:Viewport={width:'device-width',initialScale:1,themeColor:'#06332B'};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="en"><body className={`${inter.variable} ${space.variable}`}>{children}</body></html>}
