'use client'

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="alone">
      <h1>Сторінка не відкрилась</h1>
      <p>Дані на місці. Спробуйте відкрити ще раз.</p>
      <button className="btn primary" onClick={reset}>Спробувати ще раз</button>
    </main>
  )
}
