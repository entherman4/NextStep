import { AuthGate, AuthOverlay, RecordProvider, RecordScope, authClient, useAuth, useAuthUser, useQuery } from 'deepspace'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Brand } from '../../interntrack/components'
import { Dashboard } from '../../interntrack/Dashboard'
import { callAction } from '../../interntrack/client'
import { collection, entriesFrom, maxApplications, type Application } from '../../interntrack/model'
import { schemas } from '../../schemas'

export default function Home() {
  const { isLoaded, isSignedIn, userId } = useAuth()
  if (!isLoaded) return <main className="it-signin" role="status">Opening your workspace…</main>
  if (!isSignedIn) return <SignedOut />
  return <AuthGate>
    <RecordProvider key={userId}>
      <RecordScope roomId="account" schemas={schemas}><Workspace /></RecordScope>
    </RecordProvider>
  </AuthGate>
}

function SignedOut() {
  const [showAuth, setShowAuth] = useState(false)
  return <main className="it-signin">
    <section className="it-panel">
      <Brand />
      <h1>Sign in to your workspace</h1>
      <p>Your applications stay in your private DeepSpace account.</p>
      <div className="it-inline"><button className="it-button primary" onClick={() => setShowAuth(true)}>Sign in</button><Link className="it-button" to="/demo">Try the demo</Link></div>
    </section>
    {showAuth && <AuthOverlay onClose={() => setShowAuth(false)} />}
  </main>
}

function Workspace() {
  const { user } = useAuthUser()
  const query = useQuery<Application>(collection, { limit: maxApplications, orderBy: 'createdAt', orderDir: 'desc' })
  return <>
    <title>Dashboard | NextStep</title><meta name="robots" content="noindex" />
    <Dashboard rows={entriesFrom(query.records)} phase={query.status} name={user?.fullName || 'Student'} email={user?.primaryEmailAddress?.emailAddress}
      onChange={change => callAction('changeApplication', change)}
      onSignOut={() => { void authClient.signOut().then(() => window.location.assign('/')) }} />
  </>
}
