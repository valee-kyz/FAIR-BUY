import { api } from './api'

export async function uploadCloudinaryImage(
  file: File,
  token?: string,
  kind: 'catalog' | 'avatar' = 'catalog',
): Promise<string> {
  if (!token) {
    throw new Error('Sign in again before uploading an image.')
  }
  const label = kind === 'avatar' ? 'Profile picture' : 'Product image'
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error(`${label} must be a JPEG, PNG, or WebP file.`)
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error(`${label} must be 5 MB or smaller.`)
  }

  const formData = new FormData()
  formData.append('image', file)
  formData.append('kind', kind)

  // Uploads are validated, renamed and stored by the server so the browser
  // never touches Cloudinary credentials or supplies its own image URL.
  const result = await api<{ imageUrl?: string }>('/uploads/image', token, {
    method: 'POST',
    body: formData,
  })
  if (typeof result.imageUrl !== 'string' || !result.imageUrl.startsWith('https://')) {
    throw new Error('The uploaded image URL was not returned by the server.')
  }
  return result.imageUrl
}
