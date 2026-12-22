import type { Card } from '../functions/src/discovery.ts'
import type { Topic } from '../functions/src/contracts.ts'

export const favourites = ['Music', 'Film', 'Game'] as const

export function RabbitCard({ card, topic }: { card: Card; topic?: Topic }) {
    const details = [card.gender, card.pronouns, card.status, card.country, card.language].filter(
        (v) => v && v !== 'Prefer not to say',
    )
    return (
        <section className="rabbitCard">
            <div className="cardArt">
                <svg
                    viewBox="0 0 220 112"
                    aria-hidden="true"
                    fill="none"
                    stroke="#191824"
                    strokeWidth="4"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                >
                    <path
                        fill="#ffdb36"
                        d="M23 16L27 34L43 39L27 43L23 60L19 43L3 39L19 34ZM186 7L189 18L201 21L189 25L186 37L182 25L171 21L182 18Z"
                    />
                    <g transform="rotate(-8 106 67)">
                        <path
                            fill="#fffaeb"
                            d="M76 56C36 -5 85 -14 99 47L110 47C128 -19 170 5 134 56C187 92 128 121 105 107C37 119 30 73 76 56Z"
                        />
                        <path stroke="#fb84a7" strokeWidth="7" d="M78 26l8 16M130 24l-8 16" />
                        <path fill="#191824" d="M57 67H147Q138 102 107 74H101Q73 104 57 67Z" />
                        <path stroke="white" d="M76 71l-4 6M83 71l-3 5M123 71l-4 6" />
                        <path d="M94 88q8 10 11 0q6 9 12 0" />
                    </g>
                    {topic && (
                        <g transform="translate(136 52) scale(.55) rotate(9)">
                            <use href={'#rs-' + topic} />
                        </g>
                    )}
                </svg>
            </div>
            <h3>
                {card.name || 'Your alias'}
                {card.age ? ', ' + card.age : ''}
            </h3>
            <small>{details.join(' · ')}</small>
            {card.bio && <p>{card.bio}</p>}
            {card.favourites?.map(
                (v, i) =>
                    v && (
                        <div className="favourite" key={i}>
                            <b>{favourites[i]}</b> {v}
                        </div>
                    ),
            )}
            <div className="miniTags">
                {card.traits?.map((t) => (
                    <b key={t}>{t}</b>
                ))}
            </div>
        </section>
    )
}
