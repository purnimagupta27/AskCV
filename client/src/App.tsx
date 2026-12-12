import { useEffect } from "react"
import { useDispatch } from "react-redux"
import { RouterProvider } from "react-router"
import { authClient } from "./lib/auth-client"
import { sessionChanged } from "./features/auth/slice/authSlice.ts"
import {router} from "./app.routes.tsx"

const App = () => {
  const dispatch = useDispatch()
  const { data, isPending, error } = authClient.useSession()

  useEffect(() => {
    const user = data?.user
    dispatch(sessionChanged({
      status: isPending ? "loading" : error ? "error" : "ready",
      user: user && !error && !isPending
        ? { id: user.id, name: user.name, email: user.email, image: user.image }
        : null,
    }))
  }, [data, isPending, error, dispatch])

  return (
    <RouterProvider router={router} />
  )
}

export default App
