import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import App from './App.tsx'
import { ThemeProvider } from './theme/ThemeContext.tsx'
import { ProfileProvider } from './theme/ProfileContext.tsx'
import { SyncProvider } from './data/SyncContext.tsx'
import { PricesProvider } from './data/PricesContext.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <ProfileProvider>
        <SyncProvider>
          <PricesProvider>
            <BrowserRouter>
              <App />
            </BrowserRouter>
          </PricesProvider>
        </SyncProvider>
      </ProfileProvider>
    </ThemeProvider>
  </StrictMode>,
)
