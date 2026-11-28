import { ArrowRight, BriefcaseBusiness, CalendarDays, CheckCircle2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Seo } from '../components/Seo'
import { Brand, StatusPill } from '../interntrack/components'
import { seo } from '../seo'

export default function Landing() {
  return <div className="it-landing" data-testid="static-landing">
    <Seo {...seo} path="/" />
    <header><Brand /><Link className="it-button" to="/home">Sign in <ArrowRight size={16} /></Link></header>
    <main className="it-landing-grid">
      <section>
        <h1>Stay on top of your <em>internship search.</em></h1>
        <p>One private workspace to track applications, catch deadlines, and prepare for interviews.</p>
        <div className="it-inline"><Link className="it-button primary" to="/home">Open my workspace <ArrowRight size={18} /></Link><Link className="it-button" to="/demo">Try the demo</Link></div>
      </section>
      <section className="it-hero-demo" aria-label="Fictional workspace preview">
        <div className="it-panel it-hero-card">
          <div className="it-panel-head"><div><h2>Applications</h2><p>Fictional workspace preview</p></div><span className="it-metric-icon purple"><BriefcaseBusiness size={20} /></span></div>
          <div className="it-hero-row"><div><strong>Northstar Studio</strong><span>Product Design Intern</span></div><StatusPill status="Interview" /></div>
          <div className="it-hero-row"><div><strong>Juniper Labs</strong><span>Software Engineering Intern</span></div><StatusPill status="Assessment" /></div>
          <div className="it-hero-row"><div><strong>Sora Systems</strong><span>Platform Engineering Intern</span></div><StatusPill status="Offer" /></div>
          <p className="it-hero-due"><CalendarDays size={17} /> Portfolio walkthrough due soon <CheckCircle2 size={17} /></p>
        </div>
      </section>
    </main>
  </div>
}
