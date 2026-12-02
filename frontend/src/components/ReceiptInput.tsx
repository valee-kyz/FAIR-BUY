import { Camera } from 'lucide-react'

interface ReceiptInputProps {
  file: File | null
  onFile: (file: File | null) => void
  className?: string
  required?: boolean
}

const fileStyle =
  'form-control mt-2 file:mr-3 file:rounded-lg file:border-0 file:bg-[#F5EBCC] file:px-3 file:py-2 file:text-xs file:font-bold file:text-[#A67C00]'

export default function ReceiptInput({ file, onFile, className, required }: ReceiptInputProps) {
  return (
    <div className={className}>
      <div className="grid grid-cols-[1fr_auto] gap-2">
        <input
          type="file"
          required={required && !file}
          accept="image/jpeg,image/png,image/webp,application/pdf"
          onChange={(event) => onFile(event.target.files?.[0] ?? null)}
          className={fileStyle}
        />
        <button
          type="button"
          aria-label="Take a photo with your camera"
          title="Take a photo with your camera"
          onClick={() => {
            const input = document.createElement('input')
            input.type = 'file'
            input.accept = 'image/jpeg,image/png,image/webp,application/pdf'
            input.capture = 'environment'
            input.onchange = () => {
              const captured = input.files?.[0] ?? null
              onFile(captured ? new File([captured], captured.name || 'camera-photo.jpg', { type: captured.type || 'image/jpeg' }) : null)
            }
            input.click()
          }}
          className="mt-2 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#F5EBCC] px-3 text-xs font-bold text-[#A67C00] transition hover:bg-[#EDDCA8]"
        >
          <Camera size={15} /> Camera
        </button>
      </div>
      {file && <span className="mt-1 block text-xs font-medium text-[#A67C00]">{file.name}</span>}
    </div>
  )
}
