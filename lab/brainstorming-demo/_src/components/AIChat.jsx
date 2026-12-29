import { useState, useEffect, useRef } from 'react'
import { chats, reply, drafts } from '../utils/db'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import { useModel } from '../runtime'
import styles from './AIChat.module.css'

// Render assistant Markdown safely: GitHub-flavoured Markdown -> HTML, then
// sanitise to a small tag allow-list so things like **bold**, *italic*, # and
// lists display properly instead of showing as literal characters.
marked.setOptions({ gfm: true, breaks: true })
const MD_TAGS = [
  'p', 'br', 'strong', 'em', 'b', 'i', 'u', 's', 'del', 'code', 'pre',
  'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote',
  'hr', 'span', 'table', 'thead', 'tbody', 'tr', 'th', 'td',
]

function renderMarkdown(text) {
  const html = marked.parse(text || '', { async: false })
  return DOMPurify.sanitize(html, { ALLOWED_TAGS: MD_TAGS, ALLOWED_ATTR: [] })
}

/**
 * AIChat
 * Props:
 *   sessionId  - string
 *   scope      - 'individual' | 'group'
 *   scopeId    - uid (individual) or groupId (group)
 *   aiConfig   - session aiConfig object
 */
export default function AIChat({ sessionId, scope, scopeId, aiConfig }) {
  const {chat} = useModel()
  const messages = chat.filter(m=>m.scope===scope && m.scopeId===scopeId)
  const {pending,error:aiError}=chats[scope]
  const sending=!!pending
  const authorLabel=()=>scope==='group'?'P1':'You'
  const [,refresh]=useState(0)
  const input=sending?'':drafts[scope]
  function setInput(value){
    drafts[scope]=value
    refresh(n=>n+1)
  }
  const [userHeight, setUserHeight] = useState(null)
  const listRef = useRef(null)
  // Whether to keep the view pinned to the latest message. Stays true while the
  // user is at/near the bottom; set false the moment they scroll up to read, so
  // new messages (or snapshot re-fires) never yank them back down mid-read.
  const stickRef = useRef(true)
  const inputRef = useRef(null)
  // Keep the latest message in view ONLY when the user is already at the bottom.
  // Uses an instant scrollTop (not smooth scrollIntoView) so the list never
  // animates/jumps while they're reading a long reply they've scrolled up into.
  useEffect(() => {
    const el = listRef.current
    if (!el || !stickRef.current) return
    el.scrollTop = el.scrollHeight
  }, [messages, sending])

  // Track whether the user is pinned to the bottom (within a small threshold).
  function handleListScroll() {
    const el = listRef.current
    if (!el) return
    stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
  }

  // Grow the input box with its content so the whole message stays visible
  // (up to a cap, after which it scrolls) — UNLESS the user has manually
  // resized it by dragging the top handle, in which case keep their height.
  useEffect(() => {
    const el = inputRef.current
    if (!el) return
    if (userHeight != null) { el.style.height = `${userHeight}px`; return }
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 240)}px`
  }, [input, userHeight])

  async function sendMessage(e) {
    e.preventDefault()
    const text = input.trim()
    if (!text || sending) return

    stickRef.current = true
    await reply(scope,scopeId,text)
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      sendMessage(e)
    }
  }

  // Let the user drag the top border of the input to resize it — dragging up
  // makes it taller. Sets an explicit height that overrides the content
  // auto-grow (kept sticky until they drag again).
  function startResize(e) {
    e.preventDefault()
    const el = inputRef.current
    if (!el) return
    const startY = e.clientY
    const startH = el.getBoundingClientRect().height
    const maxH = Math.min(460, Math.round(window.innerHeight * 0.6))
    document.body.style.cursor = 'ns-resize'
    document.body.style.userSelect = 'none'
    // Safari < 17 only exposes the prefixed property to CSSOM, so the unprefixed
    // assignment above is silently dropped and text highlights while dragging.
    document.body.style.webkitUserSelect = 'none'
    function move(ev) {
      setUserHeight(Math.max(52, Math.min(maxH, startH + (startY - ev.clientY))))
    }
    function up() {
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
    document.body.style.webkitUserSelect = ''
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  return (
    <div className={styles.panel}>
      <div className={styles.header}>
        <span className={styles.title}>AI Assistant</span>
        <span className={styles.badge}>{scope}</span>
      </div>

      <div aria-live="polite" className={styles.messageList} ref={listRef} onScroll={handleListScroll}>
        {messages.length === 0 && !sending && (
          <div className={styles.empty}>
            <div className={styles.emptyIcon} aria-hidden="true">◈</div>
            <p>Ask the AI anything to help with your ideation.</p>
          </div>
        )}

        {messages.map(msg => (
          <div
            key={msg.id}
            className={`${styles.message} ${msg.role === 'user' ? styles.userMsg : styles.aiMsg}`}
          >
            {msg.role === 'assistant' && (
              <span className={styles.aiLabel}>AI</span>
            )}
            {msg.role === 'user' && (
              <span className={styles.userLabel}>{authorLabel(msg.authorId)}</span>
            )}
            {msg.role === 'assistant' ? (
              <div
                className={`${styles.bubble} ${styles.markdown}`}
                dangerouslySetInnerHTML={{ __html: renderMarkdown(msg.text) }}
              />
            ) : (
              <div className={styles.bubble}>
                {msg.text}
              </div>
            )}
          </div>
        ))}

        {sending && <div className={[styles.message,styles.userMsg].join(" ")}><span className={styles.userLabel}>{authorLabel()}</span><div className={styles.bubble}>{pending}</div></div>}
        {sending && (
          <div className={`${styles.message} ${styles.aiMsg}`}>
            <span className={styles.aiLabel}>AI</span>
            <div role="status" aria-label="Claude is replying" className={`${styles.bubble} ${styles.typing}`}>
              <span /><span /><span />
            </div>
          </div>
        )}
      </div>

      {aiError && <p className={styles.notice} role="alert">{aiError}</p>}
      <p className={styles.notice}>Sending shares this prompt and recent assistant chat with Anthropic. Avoid personal or confidential details.</p>
      <form className={styles.inputRow} onSubmit={sendMessage}>
        <div className={styles.inputWrap}>
          {/* Drag this top handle to resize the input (taller when dragged up) */}
          <div
            className={styles.resizeHandle}
            onPointerDown={startResize}
            title="Drag to resize"
            role="separator"
            aria-orientation="horizontal"
          >
            <div className={styles.resizeGrip} />
          </div>
          <textarea readOnly={sending} maxLength={2000}
            ref={inputRef}
            className={styles.input}
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            aria-label="Assistant message" placeholder="Ask something... (Enter to send)"
            rows={2}
          />
        </div>
        <button
          className={`btn-primary ${styles.sendBtn}`}
          type="submit"
          aria-label="Send to Claude" disabled={sending || !input.trim()}
        >
          {sending ? '...' : '→'}
        </button>
      </form>
    </div>
  )
}
