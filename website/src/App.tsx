import { useState, useEffect } from 'react'
import { Header } from './components/Header'
import { Hero } from './components/Hero'
import { Features } from './components/Features'
import { Notice } from './components/Notice'
import { Footer } from './components/Footer'
import { DownloadPage } from './pages/Download'

function useLocation() {
  const [location, setLocation] = useState(() => {
    if (typeof window !== 'undefined') {
      return window.location.pathname
    }
    return '/'
  })

  useEffect(() => {
    const handlePopState = () => {
      setLocation(window.location.pathname)
    }

    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  return location
}

export default function App() {
  const location = useLocation()

  const isDownloadPage = location === '/download'

  return (
    <>
      <Header />
      {isDownloadPage ? <DownloadPage /> : <Hero />}
      {!isDownloadPage && (
        <>
          <Features />
          <Notice />
        </>
      )}
      <Footer />
    </>
  )
}