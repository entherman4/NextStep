import { DeepSpaceAuthProvider } from 'deepspace'
import { Outlet } from 'react-router-dom'

export default function AppLayout() {
  return <DeepSpaceAuthProvider><Outlet /></DeepSpaceAuthProvider>
}
