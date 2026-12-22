import type { ReactNode } from 'react'

export function FieldLabel({ label, children }: { label: string; children: ReactNode }) {
    return (
        <label className="field">
            {label}
            {children}
        </label>
    )
}

export function choices(values: readonly string[]) {
    return values.map((v) => (
        <option key={v} value={v}>
            {v}
        </option>
    ))
}
