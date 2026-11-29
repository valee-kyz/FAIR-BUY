import { useEffect, useState } from 'react'
import { fetchReceipt } from '../lib/api'

interface AuthenticatedImageProps {
  path: string
  token: string
  alt: string
  className?: string
}

export function AuthenticatedImage({
  path,
  token,
  alt,
  className,
}: AuthenticatedImageProps) {
  const [src, setSrc] = useState('')

  useEffect(() => {
    let active = true
    let objectUrl = ''
    fetchReceipt(path, token)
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
    <div className={className} role="img" aria-label="Receipt image unavailable" />
  )
}
