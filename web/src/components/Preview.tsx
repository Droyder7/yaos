import { useState, useEffect } from 'react'
import * as Y from 'yjs'
import { marked } from 'marked'
import DOMPurify from 'dompurify'

interface Props {
  yText: Y.Text
}

export function Preview({ yText }: Props) {
  const [html, setHtml] = useState('')

  useEffect(() => {
    const render = () => {
      const raw = marked.parse(yText.toJSON())
      const sanitized = typeof raw === 'string'
        ? DOMPurify.sanitize(raw)
        : ''
      setHtml(sanitized)
    }

    render()
    yText.observe(render)
    return () => { yText.unobserve(render) }
  }, [yText])

  return (
    <div
      className="preview-pane"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
}
