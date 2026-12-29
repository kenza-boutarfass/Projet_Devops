import { useState } from 'react'
import { BriefcaseBusiness, Check, GraduationCap, Presentation } from 'lucide-react'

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
  const [selectedId, setSelectedId] = useState(null)

  return (
    <section aria-labelledby="audience-heading" className="audience-section" id="audience">
      <div className="landing-container">
        <div className="audience-heading-row">
          <div>
            <p className="section-kicker">Three profiles</p>
            <h2 id="audience-heading">Built around the way you work</h2>
          </div>
          <p>
            Select a profile to preview its workflow focus. None is locked by default — you choose your role during sign-up.
          </p>
        </div>
        <div className="audience-cards">
          {profiles.map((profile, index) => {
            const Icon = profile.icon
            const isSelected = selectedId === profile.id
            return (
              <button
                aria-pressed={isSelected}
                className={`audience-card audience-card-interactive ${isSelected ? 'audience-card-selected' : ''}`}
                key={profile.id}
                onClick={() => setSelectedId((prev) => (prev === profile.id ? null : profile.id))}
                type="button"
              >
                <div className="audience-card-topline">
                  <span>{profile.discipline}</span>
                  <span className="audience-card-index">
                    {isSelected ? <Check size={14} strokeWidth={2} aria-hidden="true" /> : `0${index + 1}`}
                  </span>
                </div>
                <span className="audience-icon-wrap" aria-hidden="true">
                  <Icon size={20} strokeWidth={1.6} />
                </span>
                <h3>{profile.title}</h3>
                <p className="audience-card-description">{profile.description}</p>
                <ul className="audience-capabilities">
                  {profile.capabilities.map((cap) => (
                    <li key={cap}>{cap}</li>
                  ))}
                </ul>
                <div className="audience-card-footer">
                  <span className="audience-footer-rule" aria-hidden="true" />
                  <span>{profile.footer}</span>
                </div>
              </button>
            )
          })}
        </div>
      </div>
    </section>
  )
}

export default AudienceSection
