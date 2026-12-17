import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { ApiError, demoLogin, login, logout, me, register, updateProfile as saveProfile, type Profile } from '../lib/api'
import { AuthContext } from './context'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    const expire = () => { if (active) setUser(null) }
    window.addEventListener('sofra:session-expired', expire)
    me().then((profile) => { if (active) setUser(profile) }).catch((error: unknown) => {
      if (active && error instanceof ApiError && error.status !== 401) console.error('Session check failed:', error.message)
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false; window.removeEventListener('sofra:session-expired', expire) }
  }, [])

  const signIn = useCallback(async (email: string, password: string) => setUser(await login(email, password)), [])
  const signUp = useCallback(async (name: string, email: string, password: string, confirmation: string) => setUser(await register(name, email, password, confirmation)), [])
  const signInToDemo = useCallback(async (role: string) => setUser(await demoLogin(role)), [])
  const signOut = useCallback(async () => { await logout(); setUser(null) }, [])
  const updateProfile = useCallback(async (name: string) => {
    const profile = await saveProfile(name)
    setUser(profile)
    return profile
  }, [])
  const sessionExpired = useCallback(() => setUser(null), [])

  return <AuthContext.Provider value={{ user, loading, signIn, signUp, signInToDemo, signOut, updateProfile, sessionExpired }}>{children}</AuthContext.Provider>
}
