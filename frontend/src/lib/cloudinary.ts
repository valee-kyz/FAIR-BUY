interface CloudinaryUploadResponse {
  secure_url?: unknown
  error?: {
    message?: unknown
  }
}

export async function uploadCloudinaryImage(file: File): Promise<string> {
  const cloudName = String(import.meta.env.VITE_CLOUDINARY_CLOUD_NAME ?? '').trim()
  const uploadPreset = String(import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET ?? '').trim()

  if (!cloudName || !uploadPreset) {
    throw new Error('Cloudinary image uploads are not configured. Set the cloud name and upload preset.')
  }
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Product image must be a JPEG, PNG, or WebP file.')
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Product images must be 5 MB or smaller.')
  }

  const formData = new FormData()
  formData.append('file', file)
  formData.append('upload_preset', uploadPreset)

  let response: Response
  try {
    response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`, {
      method: 'POST',
      body: formData,
    })
  } catch {
    throw new Error('Could not connect to Cloudinary. Check your connection and try again.')
  }

  const payload: unknown = await response.json().catch(() => null)
  const result = payload && typeof payload === 'object'
    ? payload as CloudinaryUploadResponse
    : null
  if (!response.ok) {
    const message = typeof result?.error?.message === 'string'
      ? result.error.message
      : `Cloudinary image upload failed (HTTP ${response.status}).`
    throw new Error(message)
  }
  if (typeof result?.secure_url !== 'string' || !result.secure_url.startsWith('https://')) {
    throw new Error('Cloudinary did not return a secure image URL.')
  }

  return result.secure_url
}
