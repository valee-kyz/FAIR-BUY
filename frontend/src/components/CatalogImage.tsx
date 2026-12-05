import { useEffect, useState } from 'react'
import { fetchReceipt } from '../lib/api'

// Catalog images live in a private storage bucket, so they are fetched with the
// session token and rendered from a temporary local URL.
export default function CatalogImage({
  path,
  token,
  alt,
  className,
}: {
  path: string
  token?: string
  alt: string
  className?: string
}) {
  const [src, setSrc] = useState('')

  useEffect(() => {
    let active = true
    let objectUrl = ''
    if (!path) {
      setSrc('')
      return
    }
    if (path.startsWith('https://res.cloudinary.com/')) {
      setSrc(path)
      return () => {
        active = false
      }
    }
    fetchReceipt(path, token ?? '')
      .then((url) => {
        objectUrl = url
        if (active) setSrc(url)
      })
      .catch(() => {
        if (active) setSrc('')
      })
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [path, token])

  return src ? (
    <img src={src} alt={alt} className={className} />
  ) : (
    <div className={className} role="img" aria-label={alt} />
  )
}
