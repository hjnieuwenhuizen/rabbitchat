import { useRef, useEffect, type ReactNode } from 'react'
import { X } from 'lucide-react'
import type { Topic } from '../functions/src/contracts.ts'

export function Sticker({ topic }: { topic: Topic }) {
    return (
        <svg
            className="art"
            aria-hidden="true"
            viewBox="-5 -7 150 112"
            stroke="#191824"
            strokeLinejoin="round"
            strokeLinecap="round"
            strokeWidth="3.3"
        >
            <use href={'#rs-' + topic} />
        </svg>
    )
}

export function Title({ children, accent }: { children: ReactNode; accent: string }) {
    return (
        <h1>
            {children}{' '}
            <em>
                {accent}
                <svg viewBox="0 0 220 20" aria-hidden="true">
                    <path
                        d="M3 13Q110 -1 215 10Q149 8 87 17"
                        stroke="currentColor"
                        fill="none"
                        strokeWidth="5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                    />
                </svg>
            </em>
        </h1>
    )
}

export function Dialog({
    title,
    children,
    close,
    wide = false,
}: {
    title: string
    children: ReactNode
    close: () => void
    wide?: boolean
}) {
    const ref = useRef<HTMLDialogElement>(null)

    useEffect(() => {
        ref.current?.showModal()
    }, [])
    return (
        <dialog className={wide ? 'wide' : ''} ref={ref} onClose={close} aria-labelledby="dialog-title">
            <button aria-label="Close" className="close" onClick={close}>
                <X />
            </button>
            <h2 id="dialog-title">{title}</h2>
            {children}
        </dialog>
    )
}
