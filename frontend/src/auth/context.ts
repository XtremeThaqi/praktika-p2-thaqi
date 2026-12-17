import { createContext, useContext } from 'react'
import type { Profile } from '../lib/api'

export type AuthContextValue = {
  user: Profile | null
  loading: boolean
  signIn: (email: string, password: string) => Promise<void>
  signUp: (name: string, email: string, password: string, confirmation: string) => Promise<void>
  signInToDemo: (role: string) => Promise<void>
  signOut: () => Promise<void>
  updateProfile: (name: string) => Promise<Profile>
  sessionExpired: () => void
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('AuthProvider is missing')
  return context
}
