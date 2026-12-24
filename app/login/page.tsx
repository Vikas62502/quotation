"use client"

import type React from "react"

import { useState, Suspense, useEffect } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { useAuth } from "@/lib/auth-context"
import { api, ApiError } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { SolarLogo } from "@/components/solar-logo"
import { Eye, EyeOff, Check } from "lucide-react"
import { getPostLoginPath, readSessionAccess } from "@/lib/user-access"

function LoginForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { login, loginWithOtp, isAuthenticated, authReady, role, access } = useAuth()
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [otpSent, setOtpSent] = useState(false)
  const [loginMode, setLoginMode] = useState<"password" | "otp">("password")

  const routeAfterLogin = () => {
    const redirectTo = searchParams.get("redirect")
    if (redirectTo === "account-management") {
      router.push("/dashboard/account-management")
      return
    }
    const granted = access.length > 0 ? access : readSessionAccess()
    if (granted.length > 0) {
      router.push(getPostLoginPath(granted))
      return
    }
    if (role === "hr") router.push("/dashboard/hr")
    else if (role === "installation-team") router.push("/dashboard/installer")
    else if (role === "installer") router.push("/dashboard/admin?tab=installation")
    else if (role === "metering") router.push("/dashboard/admin?tab=metering")
    else if (role === "baldev") router.push("/dashboard/baldev")
    else if (role === "visitor") router.push("/visitor/dashboard")
    else if (role === "admin" || role === "super-admin") router.push("/dashboard/admin")
    else if (role === "account-management") router.push("/dashboard/account-management")
    else router.push("/dashboard")
  }

  useEffect(() => {
    // Redirect if already logged in
    if (authReady && isAuthenticated) {
      routeAfterLogin()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, isAuthenticated, role, access, router, searchParams])

  const [credentials, setCredentials] = useState({
    username: "",
    password: "",
    otp: "",
  })
  const [otpDestination, setOtpDestination] = useState("")

  const registered = searchParams.get("registered") === "true"

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!credentials.username || !credentials.password) {
      setError("Please enter username, email, or contact number and password")
      return
    }

    setIsLoading(true)
    setError("")

    try {
      const success = await login(credentials.username, credentials.password)
      if (success) {
        setTimeout(() => {
          const granted = readSessionAccess()
          const redirectTo = searchParams.get("redirect")
          if (redirectTo === "account-management") {
            router.push("/dashboard/account-management")
          } else if (granted.length > 0) {
            router.push(getPostLoginPath(granted))
          } else {
            const userRole = localStorage.getItem("userRole")
            if (userRole === "hr") router.push("/dashboard/hr")
            else if (userRole === "installer" || userRole === "installation-team") router.push("/dashboard/installer")
            else if (userRole === "metering") router.push("/dashboard/metering")
            else if (userRole === "baldev") router.push("/dashboard/baldev")
            else if (userRole === "visitor") router.push("/visitor/dashboard")
            else if (userRole === "admin" || userRole === "super-admin") router.push("/dashboard/admin")
            else if (userRole === "account-management") router.push("/dashboard/account-management")
            else router.push("/dashboard")
          }
        }, 100)
      } else {
        setError("Invalid username, email, contact number, or password.")
      }
    } catch (err) {
      // Provide more specific error messages
      if (err instanceof ApiError) {
        setError(err.message)
      } else if (err instanceof Error) {
        setError(err.message || "Login failed. Please try again.")
      } else {
        setError("Login failed. Please check your connection and try again.")
      }
    } finally {
      setIsLoading(false)
    }
  }

  const finishLogin = () => {
    setTimeout(() => {
      const granted = readSessionAccess()
      const redirectTo = searchParams.get("redirect")
      if (redirectTo === "account-management") {
        router.push("/dashboard/account-management")
      } else if (granted.length > 0) {
        router.push(getPostLoginPath(granted))
      } else {
        const userRole = localStorage.getItem("userRole")
        if (userRole === "hr") router.push("/dashboard/hr")
        else if (userRole === "installer" || userRole === "installation-team") router.push("/dashboard/installer")
        else if (userRole === "metering") router.push("/dashboard/metering")
        else if (userRole === "baldev") router.push("/dashboard/baldev")
        else if (userRole === "visitor") router.push("/visitor/dashboard")
        else if (userRole === "admin" || userRole === "super-admin") router.push("/dashboard/admin")
        else if (userRole === "account-management") router.push("/dashboard/account-management")
        else router.push("/dashboard")
      }
    }, 100)
  }

  const handleSendOtp = async () => {
    if (!credentials.username.trim()) {
      setError("Please enter username, email, or contact number")
      return
    }
    setIsLoading(true)
    setError("")
    try {
      const result = await api.auth.sendLoginOtp(credentials.username.trim())
      setOtpSent(true)
      setOtpDestination(result.destination || "")
    } catch (err) {
      setOtpSent(false)
      if (err instanceof ApiError) setError(err.message)
      else if (err instanceof Error) setError(err.message || "Could not send OTP")
      else setError("Could not send OTP. Please try again.")
    } finally {
      setIsLoading(false)
    }
  }

  const handleOtpLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!credentials.username.trim() || !/^\d{4}$/.test(credentials.otp)) {
      setError("Please enter your login id and the 4-digit OTP")
      return
    }
    setIsLoading(true)
    setError("")
    try {
      const success = await loginWithOtp(credentials.username.trim(), credentials.otp)
      if (success) finishLogin()
      else setError("Invalid OTP. Please try again.")
    } catch (err) {
      if (err instanceof ApiError) setError(err.message)
      else if (err instanceof Error) setError(err.message || "OTP login failed")
      else setError("OTP login failed. Please try again.")
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="dealer-portal-canvas min-h-dvh flex flex-col">
      <header className="hidden md:block border-b border-border bg-background">
        <div className="container mx-auto px-4 py-4">
          <button onClick={() => router.push("/")} className="flex items-center">
            <SolarLogo size="md" />
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-5 py-8">
        <div className="w-full max-w-md space-y-4">
          <button type="button" onClick={() => router.push("/")} className="md:hidden mx-auto mb-2 flex">
            <SolarLogo size="lg" />
          </button>
          {registered && (
            <div className="p-4 bg-green-50 border border-green-200 rounded-xl text-green-700 text-sm text-center flex items-center justify-center gap-2">
              <Check className="w-4 h-4" />
              Registration successful! Please login with your credentials.
            </div>
          )}

          <Card className="border-0 bg-transparent shadow-none md:border md:border-border md:bg-card md:shadow-sm">
            <CardHeader className="text-center pb-4">
              <CardTitle className="text-2xl">Welcome Back</CardTitle>
              <CardDescription>Login with username, email, or contact number</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="mb-6 grid w-full grid-cols-2 rounded-xl bg-orange-100/60 p-[3px]">
                <button
                  type="button"
                  onClick={() => {
                    setLoginMode("password")
                    setError("")
                  }}
                  className={`h-9 rounded-md text-sm font-medium ${loginMode === "password" ? "bg-background shadow-sm" : "text-muted-foreground"}`}
                >
                  Password
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLoginMode("otp")
                    setError("")
                  }}
                  className={`h-9 rounded-md text-sm font-medium ${loginMode === "otp" ? "bg-background shadow-sm" : "text-muted-foreground"}`}
                >
                  OTP
                </button>
              </div>

                {loginMode === "password" ? (
                  <form onSubmit={handlePasswordLogin} className="space-y-4">
                    {error && (
                      <div className="p-3 bg-destructive/10 border border-destructive/20 rounded-lg text-destructive text-sm">
                        {error}
                      </div>
                    )}
                    <div className="space-y-2">
                      <Label htmlFor="username">Username, email, or contact number</Label>
                      <Input
                        id="username"
                        value={credentials.username}
                        onChange={(e) => setCredentials((prev) => ({ ...prev, username: e.target.value }))}
                        placeholder="Username, email, or contact number"
                        autoCapitalize="none"
                        autoCorrect="off"
                        className="h-11"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="password">Password</Label>
                      <div className="relative">
                        <Input
                          id="password"
                          type={showPassword ? "text" : "password"}
                          value={credentials.password}
                          onChange={(e) => setCredentials((prev) => ({ ...prev, password: e.target.value }))}
                          placeholder="Enter your password"
                          className="h-11 pr-10"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-sm">
                      <button
                        type="button"
                        onClick={() => router.push("/forgot-password")}
                        className="text-primary font-medium hover:underline"
                      >
                        Forgot Password?
                      </button>
                      <button
                        type="button"
                        onClick={() => router.push("/reset-password")}
                        className="text-muted-foreground hover:text-primary hover:underline"
                      >
                        Reset Password
                      </button>
                    </div>
                    <Button type="submit" className="w-full h-11 shadow-lg shadow-primary/25" disabled={isLoading}>
                      {isLoading ? "Logging in..." : "Login"}
                    </Button>
                  </form>
                ) : (
                  <form onSubmit={handleOtpLogin} className="space-y-4">
                    {error && (
                      <div className="p-3 bg-destructive/10 border border-destructive/20 rounded-lg text-destructive text-sm">
                        {error}
                      </div>
                    )}
                    <div className="space-y-2">
                      <Label htmlFor="otp-login-id">Username, email, or contact number</Label>
                      <Input
                        id="otp-login-id"
                        value={credentials.username}
                        onChange={(e) => {
                          setCredentials((prev) => ({ ...prev, username: e.target.value, otp: "" }))
                          setOtpSent(false)
                          setOtpDestination("")
                        }}
                        placeholder="Username, email, or contact number"
                        autoCapitalize="none"
                        autoCorrect="off"
                        className="h-11"
                      />
                    </div>
                    {otpDestination && (
                      <p className="text-sm text-muted-foreground">OTP sent to {otpDestination}</p>
                    )}
                    <div className="space-y-2">
                      <Label htmlFor="otp">OTP</Label>
                      <div className="flex gap-2">
                        <Input
                          id="otp"
                          inputMode="numeric"
                          value={credentials.otp}
                          onChange={(e) => setCredentials((prev) => ({ ...prev, otp: e.target.value.replace(/\D/g, "").slice(0, 4) }))}
                          placeholder="Enter 4-digit OTP"
                          maxLength={4}
                          disabled={!otpSent}
                          className="h-11"
                        />
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => void handleSendOtp()}
                          disabled={isLoading}
                          className="h-11 bg-transparent"
                        >
                          {otpSent ? "Resend" : "Send OTP"}
                        </Button>
                      </div>
                    </div>
                    <Button type="submit" className="w-full h-11" disabled={isLoading || !otpSent}>
                      {isLoading ? "Logging in..." : "Login with OTP"}
                    </Button>
                  </form>
                )}
            </CardContent>
          </Card>

          <p className="text-center text-sm text-muted-foreground">
            Don&apos;t have an account?{" "}
            <button onClick={() => router.push("/register")} className="text-primary font-medium hover:underline">
              Register here
            </button>
          </p>
        </div>
      </main>
    </div>
  )
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-background flex items-center justify-center">Loading...</div>}>
      <LoginForm />
    </Suspense>
  )
}
