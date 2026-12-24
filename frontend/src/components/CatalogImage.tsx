import { useEffect, useState } from 'react'
import { fetchReceipt } from '../lib/api'
import { useDelayedPending } from './OverlayFeedback'

// Catalog images live in a private storage bucket, so they are fetched with the
// session token and rendered from a temporary local URL.
export default function CatalogImage({
  path,
  token,
  alt,
  className,
  loadingSkeleton = false,
}: {
  path: string
  token?: string
  alt: string
  className?: string
  loadingSkeleton?: boolean
}) {
  const [src, setSrc] = useState('')
  const [failed, setFailed] = useState(false)
  const showSkeleton = useDelayedPending(loadingSkeleton && !src && !failed)

  useEffect(() => {
    let active = true
    let objectUrl = ''
    setFailed(false)
    if (!path) {
      setSrc('')
      setFailed(true)
      return
    }
    if (path.startsWith('https://res.cloudinary.com/')) {
      setSrc(path)
      return () => {
        active = false
      }
    }
    setSrc('')
    fetchReceipt(path, token ?? '')
      .then((url) => {
        objectUrl = url
        if (active) setSrc(url)
      })
      .catch(() => {
        if (active) {
          setSrc('')
          setFailed(true)
        }
      })
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [path, token])

  if (src) return <img src={src} alt={alt} className={className} />
  if (showSkeleton) {
    return (
      <div
        role="status"
        aria-label={`Loading ${alt}`}
        className={`${className ?? ''} animate-pulse bg-slate-200/70 motion-reduce:animate-none`}
      />
    )
  }
  return <div className={className} role="img" aria-label={alt} />
}
