import ReactMarkdown from 'react-markdown'
import remarkBreaks from 'remark-breaks'
import remarkGfm from 'remark-gfm'

type MarkdownContentProps = {
  children: string
  // Shared messages render link labels and image alt text as plain text.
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
            href && !restricted ? (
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
