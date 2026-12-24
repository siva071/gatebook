import '@fontsource-variable/noto-sans-telugu';
import './globals.css';
export const metadata = { title: 'GateBook', description: 'Apartment gate register' };
export const viewport = { width: 'device-width', initialScale: 1, themeColor: '#123f33' };
export default function Layout({ children }) { return <html lang="te" suppressHydrationWarning><body>{children}</body></html>; }
