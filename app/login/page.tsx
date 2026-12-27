import { redirect } from 'next/navigation'
import { currentUser } from '../../lib/session.ts'
import { loginAction } from '../actions.ts'
import { Form } from '../client.tsx'

export const metadata = { title: 'Вхід' }

export default async function LoginPage() {
  if (await currentUser()) redirect('/')
  return (
    <main className="login">
      <h1>Облік оплат</h1>
      <p>Клієнти, рахунки й те, хто ще не оплатив.</p>
      <Form action={loginAction} submit="Увійти">
        <label>Логін<input name="login" autoComplete="username" autoCapitalize="none" autoCorrect="off" /></label>
        <label>Пароль<input name="password" type="password" autoComplete="current-password" /></label>
      </Form>
    </main>
  )
}
