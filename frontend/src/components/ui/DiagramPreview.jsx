import { useMemo, useState } from 'react'
import { Code2, Download, Volume2, VolumeX } from 'lucide-react'

function encodeMermaidBase64(code) {
  const bytes = new TextEncoder().encode(code)
  let binary = ''
  bytes.forEach((b) => {
    binary += String.fromCharCode(b)
  })
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function DiagramPreview({ title, mermaidCode, explanation, isSpeaking, onSpeak }) {
  const [showCode, setShowCode] = useState(false)
  const [imgFailed, setImgFailed] = useState(false)

  const svgUrl = useMemo(() => {
    try {
      return `https://mermaid.ink/svg/${encodeMermaidBase64(mermaidCode)}?bgColor=ffffff`
    } catch {
      return ''
    }
  }, [mermaidCode])

  return (
    <div className="diagram-preview-card">
      <div className="diagram-preview-header">
        <strong>{title || 'Generated diagram'}</strong>
        <div className="diagram-preview-actions">
          {explanation && onSpeak && (
            <button className="status-inline-btn" onClick={onSpeak} type="button">
              {isSpeaking ? <VolumeX size={13} /> : <Volume2 size={13} />}
              {isSpeaking ? 'Stop' : 'Listen'}
            </button>
          )}
          <button className="status-inline-btn" onClick={() => setShowCode((v) => !v)} type="button">
            <Code2 size={13} /> {showCode ? 'Hide code' : 'Mermaid code'}
          </button>
          {svgUrl && !imgFailed && (
            <a className="status-inline-btn" download={`${(title || 'diagram').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.svg`} href={svgUrl} rel="noreferrer" target="_blank">
              <Download size={13} /> SVG
            </a>
          )}
        </div>
      </div>

      {svgUrl && !imgFailed ? (
        <div className="diagram-svg-wrap">
          <img
            alt={title || 'Generated Mermaid diagram'}
            onError={() => setImgFailed(true)}
            src={svgUrl}
          />
        </div>
      ) : null}

      {(showCode || imgFailed) && (
        <pre className="diagram-code-block"><code>{mermaidCode}</code></pre>
      )}

      {explanation && <p className="diagram-explanation">{explanation}</p>}
    </div>
  )
}

export default DiagramPreview
