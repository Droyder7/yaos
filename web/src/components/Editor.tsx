import { useEffect, useRef } from 'react'
import * as Y from 'yjs'
import { EditorView, basicSetup } from 'codemirror'
import { markdown } from '@codemirror/lang-markdown'
import { oneDark } from '@codemirror/theme-one-dark'
import { yCollab } from 'y-codemirror.next'

interface Props {
  yText: Y.Text
}

// Override oneDark's background to match the app's #0d1117 base
const appTheme = EditorView.theme({
  '&':                   { height: '100%', background: '#0d1117' },
  '.cm-scroller':        { overflow: 'auto', fontFamily: 'inherit' },
  '.cm-gutters':         { background: '#0d1117', borderRight: '1px solid #21262d' },
  '.cm-activeLineGutter':{ background: 'transparent' },
  '.cm-content':         { padding: '0.75rem 0' },
})

export function Editor({ yText }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!containerRef.current) return

    const view = new EditorView({
      doc: yText.toJSON(),
      extensions: [
        basicSetup,
        markdown(),
        oneDark,
        appTheme,
        yCollab(yText, null),
        EditorView.lineWrapping,
      ],
      parent: containerRef.current,
    })

    return () => { view.destroy() }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []) // component is keyed per-file — effect runs once per mount

  return <div ref={containerRef} className="editor-wrap" style={{ flex: 1 }} />
}
