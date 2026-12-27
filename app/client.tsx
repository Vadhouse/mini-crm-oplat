'use client'

import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useState, useTransition, type FormEvent, type ReactNode } from 'react'
import type { Result } from './actions.ts'

type FormProps = {
  action: (f: FormData) => Promise<Result>
  submit: string
  children?: ReactNode
  className?: string
  tone?: 'primary' | 'quiet' | 'danger'
  confirm?: string
  done?: string
}

/** Форма, яка після помилки не стирає введене і не дає надіслати себе двічі. */
export function Form({ action, submit, children, className = 'form', tone = 'primary', confirm, done }: FormProps) {
  const [pending, start] = useTransition()
  const [message, setMessage] = useState<{ text: string; bad: boolean } | null>(null)

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (pending || (confirm && !window.confirm(confirm))) return
    const form = e.currentTarget
    const data = new FormData(form)
    setMessage(null)
    start(async () => {
      try {
        const r = await action(data)
        if (r && 'error' in r) setMessage({ text: r.error, bad: true })
        else if (r) {
          form.reset()
          if (done) setMessage({ text: done, bad: false })
        }
      } catch (err) {
        // Перехід на іншу сторінку Next передає винятком, його не чіпаємо.
        if (typeof (err as { digest?: unknown })?.digest === 'string') throw err
        setMessage({ text: "Немає зв'язку. Введене збережено, спробуйте ще раз", bad: true })
      }
    })
  }

  return (
    <form className={className} onSubmit={onSubmit} noValidate>
      {children}
      {message && <p className={message.bad ? 'error' : 'done'} role={message.bad ? 'alert' : 'status'}>{message.text}</p>}
      <button className={`btn ${tone}`} disabled={pending}>{pending ? 'Зачекайте…' : submit}</button>
    </form>
  )
}

const TABS = [
  { href: '/', label: 'Рахунки', match: /^\/($|invoices)/ },
  { href: '/debtors', label: 'Хто не оплатив', match: /^\/debtors/ },
  { href: '/clients', label: 'Клієнти', match: /^\/clients/ },
]

export function Tabs() {
  const path = usePathname()
  return (
    <nav className="tabs" aria-label="Розділи">
      {TABS.map((t) => (
        <Link key={t.href} href={t.href} aria-current={t.match.test(path) ? 'page' : undefined}>{t.label}</Link>
      ))}
    </nav>
  )
}

export function FilterSelect({ name, label, options }: { name: string; label: string; options: { value: string; label: string }[] }) {
  const router = useRouter()
  const path = usePathname()
  const params = useSearchParams()
  return (
    <label className="filter">
      <span>{label}</span>
      <select
        value={params.get(name) ?? ''}
        onChange={(e) => {
          const next = new URLSearchParams(params)
          if (e.target.value) next.set(name, e.target.value)
          else next.delete(name)
          router.push(next.size ? `${path}?${next}` : path)
        }}
      >
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  )
}
