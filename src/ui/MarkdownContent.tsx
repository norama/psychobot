import ReactMarkdown from 'react-markdown'
import remarkBreaks from 'remark-breaks'
import remarkGfm from 'remark-gfm'

type MarkdownContentProps = {
  children: string
  // Renders no images and only absolute http(s) links, so content can neither
  // load remote resources nor link into application routes.
  restricted?: boolean
}

export function MarkdownContent({ children, restricted = false }: MarkdownContentProps) {
  return (
    <div className='markdown-content'>
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkBreaks]}
        skipHtml
        components={{
          ...(restricted && { img: ({ alt }) => <span>{alt}</span> }),
          a: ({ href, children }) =>
            href && (!restricted || /^https?:\/\//i.test(href)) ? (
              <a href={href} target='_blank' rel='noopener noreferrer'>
                {children}
              </a>
            ) : (
              <span>{children}</span>
            ),
        }}>
        {children}
      </ReactMarkdown>
    </div>
  )
}
