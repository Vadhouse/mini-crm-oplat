import Link from 'next/link'

export default function NotFound() {
  return (
    <main className="alone">
      <h1>Запис не знайдено</h1>
      <p>Його немає або він належить іншому менеджеру.</p>
      <Link className="btn primary" href="/">До рахунків</Link>
    </main>
  )
}
