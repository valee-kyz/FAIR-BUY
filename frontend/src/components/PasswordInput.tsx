import { useState, type CSSProperties, type InputHTMLAttributes } from 'react'
import { Eye, EyeOff, LockKeyhole } from 'lucide-react'

interface PasswordInputProps {
  value: string
  onChange: (value: string) => void
  autoComplete?: InputHTMLAttributes<HTMLInputElement>['autoComplete']
  required?: boolean
  minLength?: number
  maxLength?: number
  id?: string
  className?: string
}

export default function PasswordInput({
  value,
  onChange,
  autoComplete,
  required,
  minLength,
  maxLength,
  id,
  className = '',
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false)
  const style: CSSProperties = { paddingLeft: '2.85rem', paddingRight: '2.85rem' }
  return (
    <div className={`relative ${className}`}>
      <LockKeyhole size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
      <input
        type={visible ? 'text' : 'password'}
        autoComplete={autoComplete}
        required={required}
        minLength={minLength}
        maxLength={maxLength}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="form-control"
        style={style}
        id={id}
      />
      <button
        type="button"
        onClick={() => setVisible((current) => !current)}
        aria-label={visible ? 'Hide password' : 'Show password'}
        className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
      >
        {visible ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </div>
  )
}
