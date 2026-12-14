import { useState, useEffect, useRef } from 'react'
import { useParams, useNavigate } from '../runtime'
import { useSession, useSessionEnded } from '../runtime'
import { getContent } from '../data/defaultContent'
import { getSurveyQuestions } from '../data/formDefaults'
import GroupResults from '../components/GroupResults'
import RichText from '../components/RichText'
import styles from './Survey.module.css'

export default function Survey() {
  const { sessionId } = useParams()
  const { session } = useSession()
  const ended = useSessionEnded()
  const navigate = useNavigate()
  const [answers,setAnswers] = useState({})
  const groupId = session.reader ? null : 'team'
  const c = getContent(session).survey
  // Non-phase pages show [AI] lines when either phase's AI is enabled.
  const aiOn = !!(session?.aiConfig?.individualAI || session?.aiConfig?.groupAI)

  const groupActive = session?.phaseConfig?.groupPhaseActive
  // A question that renders NO input can never be answered, so including it in
  // the completeness gate below disabled Submit forever with nothing on screen
  // to click — the participant could not finish the study. The admin's
  // "+ Add survey question" seeds `items: []` / `options: []`, so this is one
  // forgotten step away in the builder.
  const answerable = q =>
    !(q.type === 'rating_group' && !(q.items || []).length) &&
    !(q.type === 'radio' && !(q.options || []).length)
  const visibleQuestions = getSurveyQuestions(session)
    .filter(q => !q.showIfGroup || groupActive)
    .filter(answerable)

  function setAnswer(id, value) {
    setAnswers(prev => {
      const next = { ...prev, [id]: value }
      // A conditional follow-up keeps its answer when the parent changes away
      // from the trigger — the input disappears but the text is still submitted,
      // so the Survey sheet showed e.g. a product name beside an explicit "No".
      const q = visibleQuestions.find(x => x.id === id)
      if (q && q.followUp && value !== q.followUp.trigger) delete next[q.followUp.id]
      return next
    })
  }

  function setRatingGroupAnswer(parentId, subId, value) {
    setAnswers(prev => ({
      ...prev,
      [parentId]: { ...(prev[parentId] || {}), [subId]: value },
    }))
  }

  // Only REQUIRED questions gate Submit. `q.required` is a real checkbox in the
  // admin's form builder and the footer says "Questions marked with * are
  // required", but the gate used to demand every question — so unticking
  // Required on one optional freetext greyed out Submit for good.
  const allAnswered = visibleQuestions.filter(q => q.required !== false).every(q => {
    if (q.type === 'rating_group') {
      const group = answers[q.id]
      if (!group) return false
      return (q.items || []).every(item => group[item.id] !== undefined)
    }
    if (q.type === 'radio' && q.followUp) {
      const val = answers[q.id]
      if (val === undefined || val === '') return false
      if (val === q.followUp.trigger) {
        const followUpVal = answers[q.followUp.id]
        return followUpVal !== undefined && followUpVal.trim() !== ''
      }
      return true
    }
    return answers[q.id] !== undefined && answers[q.id] !== ''
  })

  function submitSurvey(e) { e.preventDefault(); if(allAnswered) navigate('done') }
  // Group visible questions into sections
  const sections = []
  let current = null
  let num = 0

  visibleQuestions.forEach(q => {
    num++
    if (q.section) {
      current = { title: q.section, subtitle: q.sectionSubheading || '', questions: [] }
      sections.push(current)
    }
    if (!current) {
      current = { title: null, subtitle: '', questions: [] }
      sections.push(current)
    }
    current.questions.push({ ...q, num })
  })

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <span className={styles.wordmark}>Ideation Challenge</span>
      </header>

      <div className={styles.container}>
        <div className={styles.titleBlock}>
          <RichText html={c.body} aiOn={aiOn} />
        </div>

        <p>Use fictional answers or <button type="button" className="btn-ghost" onClick={()=>navigate("done")}>Skip survey</button></p>
        {session?.phaseConfig?.groupPhaseActive !== false && <GroupResults sessionId={sessionId} groupId={groupId} />}
        <form onSubmit={submitSurvey} className={styles.form}>
          {sections.map((sec, si) => (
            <div key={si} className={styles.sectionCard}>
              {sec.title && (
                <div className={styles.sectionHeading}>
                  {sec.title}
                  {sec.subtitle && (
                    <div className={styles.sectionSubheading}>{sec.subtitle}</div>
                  )}
                </div>
              )}

              <div className={styles.sectionBody}>
                {sec.questions.map((q, qi) => (
                  <div
                    key={q.id}
                    className={`${styles.question} ${qi > 0 ? styles.questionBorder : ''}`}
                  >
                    <div className={styles.qLabel} id={`${q.id}-label`}>
                      {q.text}
                      {q.required !== false && <span className={styles.req}> *</span>}
                    </div>

                    {/* ── likert5: numbered boxes ── */}
                    {q.type === 'likert5' && (
                      <div className={styles.scaleWrap}>
                        <div className={styles.boxScale} role="radiogroup" aria-labelledby={`${q.id}-label`}>
                          {[1, 2, 3, 4, 5].map(n => (
                            <label
                              key={n}
                              className={`${styles.scaleBox} ${answers[q.id] === n ? styles.scaleBoxActive : ''}`}
                            >
                              <input
                                type="radio"
                                name={q.id}
                                value={n}
                                checked={answers[q.id] === n}
                                onChange={() => setAnswer(q.id, n)}
                              />
                              <span className={styles.scaleBoxNum}>{n}</span>
                            </label>
                          ))}
                        </div>
                        <div className={styles.scaleAnchors}>
                          <span>{q.lowLabel}</span>
                          <span>{q.highLabel}</span>
                        </div>
                      </div>
                    )}

                    {/* ── rating_group: each criterion gets its own 1-5 box scale ── */}
                    {q.type === 'rating_group' && (
                      <div className={styles.ratingGroup}>
                        {(q.items || []).map(item => {
                          const ga = answers[q.id] || {}
                          return (
                            <div key={item.id} className={styles.ratingItem}>
                              <div className={styles.ratingItemLabel}>
                                {item.label}
                                {item.description && (
                                  <span className={styles.ratingItemDesc}> — {item.description}</span>
                                )}
                              </div>
                              <div className={styles.scaleWrap}>
                                <div className={styles.boxScale}>
                                  {[1, 2, 3, 4, 5].map(n => (
                                    <label
                                      key={n}
                                      className={`${styles.scaleBox} ${ga[item.id] === n ? styles.scaleBoxActive : ''}`}
                                    >
                                      <input
                                        type="radio"
                                        name={`${q.id}_${item.id}`}
                                        value={n}
                                        checked={ga[item.id] === n}
                                        onChange={() => setRatingGroupAnswer(q.id, item.id, n)}
                                      />
                                      <span className={styles.scaleBoxNum}>{n}</span>
                                    </label>
                                  ))}
                                </div>
                                {(item.lowLabel || item.highLabel) && (
                                  <div className={styles.scaleAnchors}>
                                    <span>{item.lowLabel}</span>
                                    <span>{item.highLabel}</span>
                                  </div>
                                )}
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}

                    {/* ── radio: pill buttons ── */}
                    {q.type === 'radio' && (
                      <div className={styles.radioWrap}>
                        <div className={styles.radioRow} role="radiogroup" aria-labelledby={`${q.id}-label`}>
                          {(q.options || []).map(opt => (
                            <label key={opt} className={styles.radioLabel}>
                              <input
                                type="radio"
                                name={q.id}
                                value={opt}
                                checked={answers[q.id] === opt}
                                onChange={() => setAnswer(q.id, opt)}
                              />
                              <span className={`${styles.radioPill} ${answers[q.id] === opt ? styles.radioPillActive : ''}`}>
                                {opt}
                              </span>
                            </label>
                          ))}
                        </div>
                        {q.followUp && (
                          <div className={styles.followUp}>
                            <span className={styles.followUpPrompt}>{q.followUp.prompt}</span>
                            {answers[q.id] === q.followUp.trigger && (
                              <input
                                type="text"
                                className={`input-field ${styles.followUpInput}`}
                                value={answers[q.followUp.id] || ''}
                                onChange={e => setAnswer(q.followUp.id, e.target.value)}
                                placeholder="Type your answer..."
                              />
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* ── freetext ── */}
                    {q.type === 'freetext' && (
                      <textarea
                        className={styles.freetext}
                        value={answers[q.id] || ''}
                        onChange={e => setAnswer(q.id, e.target.value)}
                        placeholder="Type your answer..."
                        aria-labelledby={`${q.id}-label`}
                        rows={3}
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}

          <div className={styles.footer}>
            <span className={styles.footerNote}>Questions marked with * are required.</span>
            <button
              className={`btn-primary ${styles.submitBtn}`}
              type="submit"
              disabled={!allAnswered}
            >
              Finish survey
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export function Done(){ return <p>Walkthrough complete.</p> }
