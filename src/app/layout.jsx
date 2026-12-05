import { Be_Vietnam_Pro } from 'next/font/google'
import { AuthProvider } from './providers'
import '@/app/globals.css'
import 'allotment/dist/style.css'
import { AppShell } from '@/components/layout/AppShell'
import { UiScope } from '@/components/layout/UiScope'
import ForcePasswordChange from '@/components/ForcePasswordChange'
import { UI_SCOPE_SCRIPT } from '@/lib/uiScope'

const appFont = Be_Vietnam_Pro({
  subsets: ['latin', 'vietnamese'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-app',
  display: 'swap',
})

export const metadata = {
  title: 'PresentX',
  description: 'Quản lý chủ đề, bài nộp và buổi thuyết trình trên lớp.',
}

export default function RootLayout({ children }) {
  return (
    // data-ui turns on the glass theme; the head script drops it on the two legacy pages before
    // the first paint, hence suppressHydrationWarning.
    <html lang="vi" data-ui="app" className={appFont.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: UI_SCOPE_SCRIPT }} />
      </head>
      <body>
        <AuthProvider>
          <UiScope />
          <ForcePasswordChange />
          <AppShell>{children}</AppShell>
        </AuthProvider>
      </body>
    </html>
  )
}
