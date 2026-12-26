import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'GoStudio — Your ideas, brought to life',
  description: 'An AI creative workspace. Create, refine, and collect images through a conversation.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
