import { useEffect, useRef, useState } from 'react'
import { BriefcaseBusiness, GraduationCap, Presentation } from 'lucide-react'
import ProfileCard from './ProfileCard.jsx'

const profiles = [
  {
    id: 'student',
    title: 'Student',
    discipline: 'Study',
    description: 'Organize studies, summarize uploaded course PDFs, prepare exams, and track TP deadlines.',
    capabilities: ['Plan study tasks', 'Query course PDFs', 'Generate revision guides', 'Draft academic emails'],
    footer: 'Built for focused study',
    icon: GraduationCap,
  },
  {
    id: 'professor',
    title: 'Professor',
    discipline: 'Teach',
    description: 'Prepare TD exercises and answer keys from syllabi, supervise student projects, and draft announcements.',
    capabilities: ['Supervise student projects', 'Generate TD & rubrics', 'Index lecture materials', 'Approve class emails'],
    footer: 'Built for teaching and supervision',
    icon: Presentation,
  },
  {
    id: 'professional',
    title: 'Professional',
    discipline: 'Deliver',
    description: 'Manage procedures, track deliverables, generate weekly reports, and approve stakeholder communications.',
    capabilities: ['Plan deliverables', 'Search internal docs', 'Generate status reports', 'Approve client emails'],
    footer: 'Built for structured work',
    icon: BriefcaseBusiness,
  },
]

function AudienceSection() {
  const sectionRef = useRef(null)
  const [isVisible, setIsVisible] = useState(false)

  useEffect(() => {
    const section = sectionRef.current
    if (!section) return undefined

    let observer
    const revealFallback = window.setTimeout(() => setIsVisible(true), 2200)
    const revealWhenVisible = () => {
      const bounds = section.getBoundingClientRect()
      if (bounds.top < window.innerHeight * 0.92 && bounds.bottom > 0) {
        setIsVisible(true)
        window.clearTimeout(revealFallback)
        observer?.disconnect()
        window.removeEventListener('scroll', revealWhenVisible)
      }
    }

    if ('IntersectionObserver' in window) {
      observer = new IntersectionObserver(([entry]) => {
        if (entry.isIntersecting) revealWhenVisible()
      }, { threshold: 0 })
      observer.observe(section)
    }

    window.addEventListener('scroll', revealWhenVisible, { passive: true })
    revealWhenVisible()

    return () => {
      window.clearTimeout(revealFallback)
      observer?.disconnect()
      window.removeEventListener('scroll', revealWhenVisible)
    }
  }, [])

  return (
    <section aria-labelledby="audience-heading" className="audience-section" id="audience" ref={sectionRef}>
      <div className="landing-container">
        <div className="audience-heading-row">
          <div>
            <p className="section-kicker">Three profiles</p>
            <h2 id="audience-heading">Built around the way you work</h2>
          </div>
          <p>
            Choose your profile once during sign-up to tailor prompts, tools, and dashboard views to your daily workflow.
          </p>
        </div>
        <div className="audience-cards">
          {profiles.map((profile, index) => (
            <ProfileCard index={index} isVisible={isVisible} key={profile.id} profile={profile} />
          ))}
        </div>
      </div>
    </section>
  )
}

export default AudienceSection